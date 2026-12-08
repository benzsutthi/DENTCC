"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarPlus,
  ClipboardList,
  Clock,
  MapPin,
  Phone,
  Sparkles,
  ChevronRight,
} from "lucide-react";
import { useLiff } from "@/components/liff/LiffProvider";
import { AppointmentStatusBadge, MophSyncBadge } from "@/components/StatusBadge";
import { formatThaiDate } from "@/lib/validators";

interface HospitalInfo {
  hcode: string;
  hospitalName: string;
  phone: string;
  address: string;
}

interface AppointmentSummary {
  id: string;
  bookingCode: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  status: string;
  mophSyncStatus: string;
  clinic: { name: string };
  service: { name: string };
}

export default function LiffHomePage() {
  const { ready, profile } = useLiff();
  const [hospital, setHospital] = useState<HospitalInfo | null>(null);
  const [upcoming, setUpcoming] = useState<AppointmentSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!ready) return;
    let mounted = true;
    async function load() {
      try {
        const [clinicsRes, myRes] = await Promise.all([
          fetch("/api/clinics"),
          fetch(
            `/api/appointments/my?lineUserId=${encodeURIComponent(
              profile.userId
            )}`
          ),
        ]);
        const clinicsData = await clinicsRes.json();
        const myData = await myRes.json();
        if (!mounted) return;
        setHospital(clinicsData.hospital || null);
        const activeList = (myData.appointments || []).filter(
          (a: AppointmentSummary) =>
            a.status === "CONFIRMED" ||
            a.status === "RESCHEDULED" ||
            a.status === "CHECKED_IN"
        );
        setUpcoming(activeList.slice(0, 2));
      } finally {
        if (mounted) setLoading(false);
      }
    }
    load();
    return () => {
      mounted = false;
    };
  }, [ready, profile.userId]);

  return (
    <div className="space-y-4">
      {/* Hospital Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white p-5 shadow-md">
        <div className="flex items-center gap-2 text-emerald-100 text-xs font-medium mb-1">
          <Sparkles className="w-3.5 h-3.5" />
          รหัสสถานพยาบาล {hospital?.hcode || "10670"}
        </div>
        <h1 className="text-lg font-bold leading-snug">
          {hospital?.hospitalName || "กลุ่มงานทันตกรรม โรงพยาบาลตัวอย่าง"}
        </h1>
        <div className="mt-3 space-y-1 text-xs text-emerald-50/90">
          <div className="flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <span>{hospital?.address || "อาคารผู้ป่วยนอก ชั้น 2"}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Phone className="w-3.5 h-3.5 shrink-0" />
            <span>{hospital?.phone || "02-590-1234"}</span>
          </div>
        </div>
      </div>

      {/* Primary CTA Actions */}
      <div className="grid grid-cols-2 gap-3">
        <Link
          href="/liff/book"
          className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-sm hover:border-emerald-400 active:scale-[0.99] transition flex flex-col items-start gap-2"
        >
          <div className="w-10 h-10 rounded-xl bg-[#06C755]/15 text-[#059640] flex items-center justify-center">
            <CalendarPlus className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-slate-900 text-sm">จองนัดทันตกรรม</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              เลือกวัน-เวลา รับคิวทันที
            </div>
          </div>
        </Link>

        <Link
          href="/liff/appointments"
          className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm hover:border-teal-400 active:scale-[0.99] transition flex flex-col items-start gap-2"
        >
          <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
            <ClipboardList className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-slate-900 text-sm">นัดหมายของฉัน</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              ดูบัตรนัด QR / เลื่อนนัด
            </div>
          </div>
        </Link>
      </div>

      {/* Upcoming Appointments */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-bold text-slate-900 text-sm">นัดหมายที่กำลังจะมาถึง</h2>
          <Link
            href="/liff/appointments"
            className="text-xs text-emerald-700 font-medium hover:underline"
          >
            ดูทั้งหมด
          </Link>
        </div>

        {loading ? (
          <div className="py-6 text-center text-xs text-slate-400">
            กำลังโหลดข้อมูลนัดหมาย...
          </div>
        ) : upcoming.length === 0 ? (
          <div className="py-6 text-center">
            <p className="text-xs text-slate-500">ยังไม่มีรายการนัดหมายที่กำลังจะมาถึง</p>
            <Link
              href="/liff/book"
              className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
            >
              <CalendarPlus className="w-4 h-4" />
              เริ่มจองนัดออนไลน์
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {upcoming.map((appt) => (
              <Link
                key={appt.id}
                href={`/liff/appointments/${appt.id}`}
                className="block p-3.5 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-emerald-50/40 hover:border-emerald-200 transition"
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-bold text-emerald-800">
                    {appt.bookingCode}
                  </span>
                  <div className="flex items-center gap-1">
                    <AppointmentStatusBadge status={appt.status} />
                  </div>
                </div>
                <div className="text-sm font-semibold text-slate-900">
                  {appt.service.name}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {appt.clinic.name}
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1 font-medium">
                    <Clock className="w-3.5 h-3.5 text-emerald-600" />
                    {formatThaiDate(appt.appointmentDate)} • {appt.startTime}–
                    {appt.endTime} น.
                  </span>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </div>
                <div className="mt-2">
                  <MophSyncBadge status={appt.mophSyncStatus} />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Instructions */}
      <div className="bg-emerald-50/80 border border-emerald-100 rounded-2xl p-4 text-xs text-emerald-900 space-y-1">
        <div className="font-bold">คำแนะนำก่อนเข้ารับบริการ</div>
        <p>• กรุณามาก่อนเวลานัดอย่างน้อย 15 นาที พร้อมบัตรประชาชนตัวจริง</p>
        <p>• ยื่นบัตรนัด QR Code ในหน้านี้ที่จุดลงทะเบียนแผนกทันตกรรม</p>
        <p>• ระบบซิงค์ข้อมูลนัดหมายกับ MOPH Appointment Data Hub อัตโนมัติ</p>
      </div>
    </div>
  );
}
