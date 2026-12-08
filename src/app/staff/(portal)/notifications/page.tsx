"use client";

import { useEffect, useState } from "react";
import { BellRing, Send, RefreshCw } from "lucide-react";

interface NotificationRow {
  id: string;
  lineUserId: string;
  type: string;
  status: string;
  title: string;
  errorMessage?: string | null;
  createdAt: string;
  appointment?: {
    bookingCode: string;
    appointmentDate: string;
    startTime: string;
    patient: { fullName: string };
  } | null;
}

export default function StaffNotificationsPage() {
  const [logs, setLogs] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [triggering, setTriggering] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch("/api/staff/notifications");
      const data = await res.json();
      setLogs(data.logs || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function triggerTomorrowReminders() {
    setTriggering(true);
    setResultMsg(null);
    try {
      const res = await fetch("/api/cron/reminders", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setResultMsg(
          `ส่งแจ้งเตือนนัดหมายสำหรับวันพรุ่งนี้ (${data.targetDate}) เรียบร้อยแล้วจำนวน ${data.sentCount} รายการ`
        );
        await load();
      } else {
        setResultMsg(data.error || "ไม่สามารถส่งแจ้งเตือนได้");
      }
    } finally {
      setTriggering(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            ระบบแจ้งเตือน LINE Flex Message
          </h1>
          <p className="text-sm text-slate-500">
            ตรวจสอบประวัติการส่งบัตรนัด แจ้งเตือนก่อนวันนัด และแจ้งเลื่อนนัดฉุกเฉิน
          </p>
        </div>

        <button
          type="button"
          disabled={triggering}
          onClick={triggerTomorrowReminders}
          className="px-4 py-2.5 rounded-xl bg-[#06C755] hover:bg-[#05a847] text-white text-xs font-bold inline-flex items-center gap-2 self-start"
        >
          <Send className="w-4 h-4" />
          {triggering
            ? "กำลังส่งแจ้งเตือน..."
            : "ส่งแจ้งเตือนนัดวันพรุ่งนี้ทันที"}
        </button>
      </div>

      {resultMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl p-4 text-xs font-medium flex items-center gap-2">
          <BellRing className="w-4 h-4 text-emerald-600" />
          <span>{resultMsg}</span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="font-bold text-slate-900 text-sm">
            ประวัติการส่งข้อความแจ้งเตือน LINE ({logs.length})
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

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-400">
            กำลังโหลดประวัติแจ้งเตือน...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">เวลาที่ส่ง</th>
                  <th className="px-4 py-3">ประเภท</th>
                  <th className="px-4 py-3">หัวข้อ / ผู้รับบริการ</th>
                  <th className="px-4 py-3">LINE User ID</th>
                  <th className="px-4 py-3">สถานะ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((n) => (
                  <tr key={n.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {new Date(n.createdAt).toLocaleString("th-TH")}
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded bg-slate-100 font-semibold text-slate-700">
                        {n.type}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{n.title}</div>
                      {n.appointment && (
                        <div className="text-slate-500">
                          {n.appointment.patient.fullName} •{" "}
                          {n.appointment.bookingCode}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500">
                      {n.lineUserId}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          n.status === "SENT"
                            ? "bg-emerald-100 text-emerald-800"
                            : n.status === "SANDBOX"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {n.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
