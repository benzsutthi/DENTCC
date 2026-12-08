"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarCheck,
  Users,
  RefreshCw,
  CheckCircle,
  Clock,
  ArrowRight,
} from "lucide-react";
import {
  AppointmentStatusBadge,
  MophSyncBadge,
  SourceBadge,
} from "@/components/StatusBadge";
import { formatThaiDate } from "@/lib/validators";

interface DashboardData {
  today: string;
  hospital?: { hcode: string; hospitalName: string; mophMode: string };
  metrics: {
    totalToday: number;
    checkedInToday: number;
    totalQuotaToday: number;
    totalBookedToday: number;
    lineCount: number;
    mophCount: number;
    staffCount: number;
    totalPendingMoph: number;
    totalFailedMoph: number;
  };
  todayAppointments: Array<{
    id: string;
    bookingCode: string;
    startTime: string;
    endTime: string;
    source: string;
    status: string;
    mophSyncStatus: string;
    patient: { fullName: string; phone: string };
    clinic: { name: string };
    service: { name: string };
  }>;
}

export default function StaffDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch("/api/staff/dashboard");
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function quickStatus(id: string, status: string) {
    const res = await fetch(`/api/appointments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) await load();
  }

  if (loading || !data) {
    return (
      <div className="py-16 text-center text-sm text-slate-500">
        กำลังโหลดข้อมูลภาพรวมวันนี้...
      </div>
    );
  }

  const m = data.metrics;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            ภาพรวมนัดหมายวันนี้ ({formatThaiDate(data.today)})
          </h1>
          <p className="text-sm text-slate-500">
            {data.hospital?.hospitalName} • รหัสสถานพยาบาล{" "}
            <span className="font-mono font-semibold">{data.hospital?.hcode}</span>{" "}
            • MOPH Mode:{" "}
            <span className="font-semibold text-emerald-700">
              {data.hospital?.mophMode}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          รีเฟรชข้อมูล
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>นัดหมายวันนี้ (Active)</span>
            <CalendarCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-3xl font-bold text-slate-900">
            {m.totalToday}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            LINE: {m.lineCount} • MOPH: {m.mophCount} • เจ้าหน้าที่: {m.staffCount}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>เช็กอิน / รับบริการแล้ว</span>
            <Users className="w-4 h-4 text-sky-600" />
          </div>
          <div className="mt-2 text-3xl font-bold text-slate-900">
            {m.checkedInToday}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            จากทั้งหมด {m.totalToday} รายการวันนี้
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>อัตราการใช้งานโควตาวันนี้</span>
            <Clock className="w-4 h-4 text-teal-600" />
          </div>
          <div className="mt-2 text-3xl font-bold text-slate-900">
            {m.totalBookedToday} / {m.totalQuotaToday}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            ว่างอีก {Math.max(0, m.totalQuotaToday - m.totalBookedToday)} คิว
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>สถานะซิงค์ MOPH Data Hub</span>
            <RefreshCw className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-3xl font-bold text-emerald-700">
            {m.totalFailedMoph === 0 ? "ปกติ" : `${m.totalFailedMoph} ผิดพลาด`}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            รอส่ง: {m.totalPendingMoph} • ผิดพลาด: {m.totalFailedMoph}
          </div>
        </div>
      </div>

      {/* Today's Queue Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="font-bold text-slate-900 text-base">
            คิวนัดหมายประจำวันนี้
          </h2>
          <Link
            href="/staff/appointments"
            className="text-xs font-semibold text-emerald-700 hover:underline inline-flex items-center gap-1"
          >
            จัดการนัดหมายทั้งหมด
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {data.todayAppointments.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            ยังไม่มีรายการนัดหมายสำหรับวันนี้
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-5 py-3">เวลา / รหัสนัด</th>
                  <th className="px-5 py-3">ผู้รับบริการ</th>
                  <th className="px-5 py-3">คลินิก / หัตถการ</th>
                  <th className="px-5 py-3">ช่องทาง</th>
                  <th className="px-5 py-3">สถานะ / MOPH</th>
                  <th className="px-5 py-3 text-right">ดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.todayAppointments.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <div className="font-bold text-slate-900">
                        {a.startTime} – {a.endTime}
                      </div>
                      <div className="text-xs font-mono text-emerald-700">
                        {a.bookingCode}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-slate-900">
                        {a.patient.fullName}
                      </div>
                      <div className="text-xs text-slate-500">
                        {a.patient.phone}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-900">
                        {a.service.name}
                      </div>
                      <div className="text-xs text-slate-500">{a.clinic.name}</div>
                    </td>
                    <td className="px-5 py-3.5">
                      <SourceBadge source={a.source} />
                    </td>
                    <td className="px-5 py-3.5 space-y-1">
                      <div>
                        <AppointmentStatusBadge status={a.status} />
                      </div>
                      <div>
                        <MophSyncBadge status={a.mophSyncStatus} />
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right space-x-1.5">
                      {a.status === "CONFIRMED" || a.status === "RESCHEDULED" ? (
                        <button
                          type="button"
                          onClick={() => quickStatus(a.id, "CHECKED_IN")}
                          className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <CheckCircle className="w-3.5 h-3.5" />
                          เช็กอิน
                        </button>
                      ) : null}
                      {a.status === "CHECKED_IN" ? (
                        <button
                          type="button"
                          onClick={() => quickStatus(a.id, "COMPLETED")}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                        >
                          เสร็จสิ้น
                        </button>
                      ) : null}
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
