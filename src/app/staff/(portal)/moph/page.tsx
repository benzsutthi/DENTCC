"use client";

import { useEffect, useState } from "react";
import {
  RefreshCw,
  Download,
  Upload,
  CheckCircle2,
  XCircle,
  Settings2,
  PlugZap,
} from "lucide-react";

interface HospitalConfig {
  hcode: string;
  hospitalName: string;
  phone: string;
  address: string;
  mophMode: "SANDBOX" | "LIVE";
  mophApiBaseUrl: string;
  mophApiToken: string;
  mophPushPath: string;
  mophPullPath: string;
  lineMode: "SANDBOX" | "LIVE";
  lineLiffId: string;
  lineChannelToken: string;
}

interface SyncLogRow {
  id: string;
  direction: string;
  action: string;
  status: string;
  httpStatus?: number | null;
  errorMessage?: string | null;
  createdAt: string;
  appointment?: {
    id: string;
    bookingCode: string;
    mophAppointmentId?: string | null;
  } | null;
}

export default function StaffMophPage() {
  const [config, setConfig] = useState<HospitalConfig | null>(null);
  const [logs, setLogs] = useState<SyncLogRow[]>([]);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );
  const [busy, setBusy] = useState(false);

  async function load() {
    const [cfgRes, logRes] = await Promise.all([
      fetch("/api/staff/moph/config"),
      fetch("/api/staff/moph/logs"),
    ]);
    const cfgData = await cfgRes.json();
    const logData = await logRes.json();
    if (cfgData.config) setConfig(cfgData.config);
    setLogs(logData.logs || []);
  }

  useEffect(() => {
    load();
  }, []);

  async function saveConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!config) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/staff/moph/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      const data = await res.json();
      if (res.ok) {
        setBanner({ type: "ok", text: "บันทึกการตั้งค่า MOPH & LINE เรียบร้อยแล้ว" });
        setConfig(data.config);
      } else {
        setBanner({ type: "err", text: data.error || "บันทึกไม่สำเร็จ (ต้องใช้สิทธิ์ ADMIN)" });
      }
    } finally {
      setBusy(false);
    }
  }

  async function triggerSync(action: "TEST" | "PULL" | "PUSH_PENDING", appointmentId?: string) {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/staff/moph/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: appointmentId ? "PUSH_SINGLE" : action,
          appointmentId,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        if (action === "TEST") {
          setBanner({ type: "ok", text: data.message });
        } else if (action === "PULL") {
          setBanner({
            type: "ok",
            text: `ดึงรายการนัดจาก MOPH สำเร็จ — นำเข้าใหม่ ${data.imported} รายการ (ข้ามรายการที่มีแล้ว ${data.skipped})`,
          });
        } else {
          setBanner({
            type: "ok",
            text: `ส่งข้อมูลขึ้น MOPH Data Hub เรียบร้อยแล้ว`,
          });
        }
      } else {
        setBanner({ type: "err", text: data.error || data.message || "ซิงค์ไม่สำเร็จ" });
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            เชื่อมต่อ MOPH Appointment Data Hub
          </h1>
          <p className="text-sm text-slate-500">
            ซิงค์ข้อมูลนัดหมาย 2 ทางกับ{" "}
            <span className="font-mono text-emerald-700">
              moph-appointment-cms.moph.go.th
            </span>{" "}
            (รองรับทั้งโหมด Sandbox และ Live Open API)
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => triggerSync("TEST")}
            className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
          >
            <PlugZap className="w-4 h-4 text-teal-600" />
            ทดสอบการเชื่อมต่อ
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => triggerSync("PULL")}
            className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            Pull นัดจาก MOPH/หมอพร้อม
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => triggerSync("PUSH_PENDING")}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Upload className="w-4 h-4" />
            Push นัดค้างส่งขึ้น MOPH
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-2xl p-4 text-xs font-medium flex items-center gap-2 border ${
            banner.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          {banner.type === "ok" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Config Form */}
      {config && (
        <form
          onSubmit={saveConfig}
          className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4"
        >
          <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
            <Settings2 className="w-4 h-4 text-emerald-600" />
            ตั้งค่าการเชื่อมต่อ Open API (MOPH & LINE)
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                รหัสสถานพยาบาล 5 หลัก (HCODE)
              </label>
              <input
                type="text"
                maxLength={5}
                value={config.hcode}
                onChange={(e) => setConfig({ ...config, hcode: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                ชื่อหน่วยงาน / โรงพยาบาล
              </label>
              <input
                type="text"
                value={config.hospitalName}
                onChange={(e) =>
                  setConfig({ ...config, hospitalName: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                โหมดการทำงาน MOPH API
              </label>
              <select
                value={config.mophMode}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    mophMode: e.target.value as "SANDBOX" | "LIVE",
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              >
                <option value="SANDBOX">SANDBOX (จำลอง API สำหรับทดสอบ)</option>
                <option value="LIVE">LIVE (เชื่อมต่อ MOPH Open API จริง)</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                MOPH Open API Base URL
              </label>
              <input
                type="url"
                value={config.mophApiBaseUrl}
                onChange={(e) =>
                  setConfig({ ...config, mophApiBaseUrl: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                MOPH Bearer Token / API Key
              </label>
              <input
                type="password"
                value={config.mophApiToken}
                onChange={(e) =>
                  setConfig({ ...config, mophApiToken: e.target.value })
                }
                placeholder="ใส่ Token เมื่อสลับเป็นโหมด LIVE"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                โหมดแจ้งเตือน LINE Messaging API
              </label>
              <select
                value={config.lineMode}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    lineMode: e.target.value as "SANDBOX" | "LIVE",
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              >
                <option value="SANDBOX">SANDBOX (บันทึก Log ไม่ยิง LINE จริง)</option>
                <option value="LIVE">LIVE (ส่ง Flex Message ผ่าน LINE OA จริง)</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                LINE Channel Access Token
              </label>
              <input
                type="password"
                value={config.lineChannelToken}
                onChange={(e) =>
                  setConfig({ ...config, lineChannelToken: e.target.value })
                }
                placeholder="ใส่ Channel Access Token จาก LINE Developers Console"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
            >
              บันทึกการตั้งค่า (เฉพาะ Admin)
            </button>
          </div>
        </form>
      )}

      {/* Sync Logs */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="font-bold text-slate-900 text-sm">
            ประวัติการซิงค์ MOPH Appointment Data Hub (Sync Logs)
          </h2>
          <button
            type="button"
            onClick={load}
            className="text-xs text-slate-500 hover:text-slate-900 inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            รีเฟรช
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">เวลา</th>
                <th className="px-4 py-3">ทิศทาง / Action</th>
                <th className="px-4 py-3">รหัสนัด / MOPH ID</th>
                <th className="px-4 py-3">ผลลัพธ์</th>
                <th className="px-4 py-3 text-right">ดำเนินการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString("th-TH")}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded font-semibold ${
                        log.direction === "PUSH"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-sky-100 text-sky-800"
                      }`}
                    >
                      {log.direction}
                    </span>{" "}
                    <span className="font-mono text-slate-600">{log.action}</span>
                  </td>
                  <td className="px-4 py-3 font-mono">
                    <div>{log.appointment?.bookingCode || "-"}</div>
                    {log.appointment?.mophAppointmentId && (
                      <div className="text-[11px] text-slate-400">
                        {log.appointment.mophAppointmentId}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded-full font-semibold ${
                        log.status === "SUCCESS"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      {log.status} {log.httpStatus ? `(${log.httpStatus})` : ""}
                    </span>
                    {log.errorMessage && (
                      <div className="text-rose-600 mt-0.5">{log.errorMessage}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {log.appointment?.id && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          triggerSync("PUSH_PENDING", log.appointment!.id)
                        }
                        className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-medium"
                      >
                        ส่งซ้ำ
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
