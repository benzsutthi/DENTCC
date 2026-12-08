"use client";

import { useEffect, useState, use } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import {
  CheckCircle2,
  ArrowLeft,
  CalendarX2,
  AlertTriangle,
  Building2,
} from "lucide-react";
import {
  AppointmentStatusBadge,
  MophSyncBadge,
} from "@/components/StatusBadge";
import { formatThaiDate, maskCID } from "@/lib/validators";

interface AppointmentDetail {
  id: string;
  bookingCode: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  status: string;
  symptoms?: string | null;
  rescheduleReason?: string | null;
  mophAppointmentId?: string | null;
  mophSyncStatus: string;
  patient: {
    fullName: string;
    cid: string;
    phone: string;
    healthRight: string;
  };
  clinic: { name: string };
  service: { name: string };
  dentist?: { fullName: string; licenseNo?: string | null } | null;
}

export default function LiffAppointmentCardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const searchParams = useSearchParams();
  const isNew = searchParams.get("new") === "1";

  const [appointment, setAppointment] = useState<AppointmentDetail | null>(null);
  const [hospitalName, setHospitalName] = useState(
    "กลุ่มงานทันตกรรม โรงพยาบาลตัวอย่าง"
  );
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch(`/api/appointments/${id}`);
      const data = await res.json();
      if (res.ok) {
        setAppointment(data.appointment);
        if (data.hospital?.hospitalName) {
          setHospitalName(data.hospital.hospitalName);
        }
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function handleCancel() {
    if (!confirm("ยืนยันการยกเลิกนัดหมายนี้ใช่หรือไม่?")) return;
    setCancelling(true);
    try {
      const res = await fetch(`/api/appointments/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "CANCELLED",
          rescheduleReason: "ผู้รับบริการยกเลิกนัดผ่าน LINE LIFF",
        }),
      });
      if (res.ok) {
        await load();
      }
    } finally {
      setCancelling(false);
    }
  }

  if (loading) {
    return (
      <div className="py-12 text-center text-xs text-slate-400">
        กำลังโหลดบัตรนัดดิจิทัล...
      </div>
    );
  }

  if (!appointment) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center">
        <p className="text-sm font-semibold text-slate-700">ไม่พบข้อมูลบัตรนัด</p>
        <Link
          href="/liff/appointments"
          className="mt-3 inline-block text-xs text-emerald-700 underline"
        >
          กลับหน้านัดหมายของฉัน
        </Link>
      </div>
    );
  }

  const canCancel =
    appointment.status === "CONFIRMED" || appointment.status === "RESCHEDULED";

  return (
    <div className="space-y-4">
      <Link
        href="/liff/appointments"
        className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        กลับไปหน้านัดหมายของฉัน
      </Link>

      {isNew && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 flex items-start gap-2.5 text-emerald-900">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          <div className="text-xs">
            <div className="font-bold">จองนัดหมายสำเร็จและยืนยันคิวแล้ว!</div>
            <p className="mt-0.5 text-emerald-800">
              ระบบได้ส่งบัตรนัดผ่าน LINE Flex Message และซิงค์ไปยัง MOPH
              Appointment Data Hub เรียบร้อยแล้ว
            </p>
          </div>
        </div>
      )}

      {/* Digital Appointment Card */}
      <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-md">
        <div className="bg-gradient-to-r from-emerald-700 to-teal-700 text-white p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-100">
              <Building2 className="w-3.5 h-3.5" />
              บัตรนัดดิจิทัล (Digital Appointment Card)
            </span>
            <AppointmentStatusBadge status={appointment.status} />
          </div>
          <div className="mt-2 text-xl font-bold tracking-wide">
            {appointment.bookingCode}
          </div>
          <div className="text-xs text-emerald-100 mt-0.5">{hospitalName}</div>
        </div>

        <div className="p-5 space-y-4">
          {/* QR Code */}
          <div className="flex flex-col items-center justify-center py-3 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
            <QRCodeSVG
              value={JSON.stringify({
                bookingCode: appointment.bookingCode,
                mophId: appointment.mophAppointmentId,
                date: appointment.appointmentDate,
                time: appointment.startTime,
              })}
              size={140}
              bgColor="#f8fafc"
              fgColor="#064e3b"
            />
            <span className="mt-2 text-[11px] text-slate-500">
              แสดง QR Code นี้ที่เคาน์เตอร์แผนกทันตกรรมเพื่อเช็กอิน
            </span>
          </div>

          {appointment.rescheduleReason && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">หมายเหตุการเปลี่ยนแปลงนัด:</div>
                <div>{appointment.rescheduleReason}</div>
              </div>
            </div>
          )}

          {/* Details */}
          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">วันที่นัด</span>
              <span className="font-bold text-emerald-800">
                {formatThaiDate(appointment.appointmentDate)}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">เวลา</span>
              <span className="font-bold text-slate-900">
                {appointment.startTime} – {appointment.endTime} น.
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">คลินิก</span>
              <span className="font-medium text-slate-900 text-right">
                {appointment.clinic.name}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">หัตถการ</span>
              <span className="font-semibold text-slate-900 text-right">
                {appointment.service.name}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">ทันตแพทย์</span>
              <span className="text-slate-900 text-right">
                {appointment.dentist?.fullName || "ทันตแพทย์ประจำเวร"}
              </span>
            </div>

            <hr className="border-slate-100" />

            <div className="flex justify-between gap-2">
              <span className="text-slate-500">ผู้รับบริการ</span>
              <span className="font-semibold text-slate-900">
                {appointment.patient.fullName}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">เลขบัตรประชาชน</span>
              <span className="font-mono text-slate-700">
                {maskCID(appointment.patient.cid)}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">สิทธิการรักษา</span>
              <span className="text-slate-700">
                {appointment.patient.healthRight}
              </span>
            </div>
            <div className="flex justify-between items-center gap-2 pt-1">
              <span className="text-slate-500">MOPH Data Hub</span>
              <div className="text-right">
                <MophSyncBadge status={appointment.mophSyncStatus} />
                {appointment.mophAppointmentId && (
                  <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                    {appointment.mophAppointmentId}
                  </div>
                )}
              </div>
            </div>
          </div>

          {canCancel && (
            <div className="pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={cancelling}
                onClick={handleCancel}
                className="w-full py-2.5 rounded-xl border border-rose-200 text-rose-700 bg-rose-50 hover:bg-rose-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <CalendarX2 className="w-4 h-4" />
                {cancelling ? "กำลังยกเลิกนัด..." : "ยกเลิกนัดหมายนี้"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
