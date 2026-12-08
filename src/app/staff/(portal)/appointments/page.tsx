"use client";

import { useEffect, useState } from "react";
import {
  Search,
  AlertTriangle,
  CheckCircle,
  XCircle,
  RefreshCw,
} from "lucide-react";
import {
  AppointmentStatusBadge,
  MophSyncBadge,
  SourceBadge,
} from "@/components/StatusBadge";
import { formatThaiDate, maskCID } from "@/lib/validators";

interface AppointmentRow {
  id: string;
  bookingCode: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  source: string;
  status: string;
  symptoms?: string | null;
  rescheduleReason?: string | null;
  mophSyncStatus: string;
  patient: { fullName: string; cid: string; phone: string; healthRight: string };
  clinic: { id: string; name: string };
  service: { name: string };
}

interface SlotOption {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  availableQuota: number;
}

export default function StaffAppointmentsPage() {
  const [appointments, setAppointments] = useState<AppointmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");

  // Emergency Reschedule Modal state
  const [rescheduleTarget, setRescheduleTarget] =
    useState<AppointmentRow | null>(null);
  const [availableSlots, setAvailableSlots] = useState<SlotOption[]>([]);
  const [newSlotId, setNewSlotId] = useState("");
  const [reason, setReason] = useState(
    "ทันตแพทย์ติดภารกิจฉุกเฉิน โรงพยาบาลขออนุญาตเลื่อนนัดหมายของท่าน"
  );
  const [submitting, setSubmitting] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("search", search.trim());
      if (statusFilter) qs.set("status", statusFilter);
      if (sourceFilter) qs.set("source", sourceFilter);
      const res = await fetch(`/api/staff/appointments?${qs.toString()}`);
      const data = await res.json();
      setAppointments(data.appointments || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, sourceFilter]);

  async function updateStatus(id: string, status: string) {
    const res = await fetch(`/api/appointments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) await load();
  }

  async function openEmergencyReschedule(appt: AppointmentRow) {
    setRescheduleTarget(appt);
    setNewSlotId("");
    const res = await fetch(
      `/api/slots?clinicId=${encodeURIComponent(appt.clinic.id)}`
    );
    const data = await res.json();
    const openSlots: SlotOption[] = (data.slots || []).filter(
      (s: SlotOption) => s.availableQuota > 0
    );
    setAvailableSlots(openSlots);
    if (openSlots.length > 0) setNewSlotId(openSlots[0].id);
  }

  async function submitEmergencyReschedule(e: React.FormEvent) {
    e.preventDefault();
    if (!rescheduleTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/staff/appointments/${rescheduleTarget.id}/emergency-reschedule`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ newSlotId: newSlotId || undefined, reason }),
        }
      );
      if (res.ok) {
        setRescheduleTarget(null);
        await load();
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">จัดการรายการนัดหมาย</h1>
        <p className="text-sm text-slate-500">
          ค้นหา ตรวจสอบ เช็กอิน ยกเลิก หรือขอเลื่อนนัดฉุกเฉินพร้อมส่งแจ้งเตือนผู้ป่วยทาง LINE ทันที
        </p>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3 items-center shadow-sm">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            load();
          }}
          className="flex-1 min-w-[220px] flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหารหัสนัด, ชื่อผู้ป่วย, เลขบัตรประชาชน, เบอร์โทร..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold"
          >
            ค้นหา
          </button>
        </form>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
        >
          <option value="">ทุกสถานะ</option>
          <option value="CONFIRMED">ยืนยันนัดแล้ว</option>
          <option value="CHECKED_IN">เช็กอินแล้ว</option>
          <option value="COMPLETED">รับบริการแล้ว</option>
          <option value="RESCHEDULED">เลื่อนนัดแล้ว</option>
          <option value="CANCELLED">ยกเลิกนัด</option>
        </select>

        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
        >
          <option value="">ทุกช่องทาง</option>
          <option value="LINE_LIFF">LINE LIFF</option>
          <option value="MOPH_HUB">MOPH / หมอพร้อม</option>
          <option value="STAFF_PORTAL">เจ้าหน้าที่ลงนัด</option>
        </select>

        <button
          type="button"
          onClick={load}
          className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
          title="รีเฟรช"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-400">
            กำลังโหลดรายการนัดหมาย...
          </div>
        ) : appointments.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            ไม่พบรายการนัดหมายตามเงื่อนไขที่ค้นหา
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">วัน-เวลา / รหัสนัด</th>
                  <th className="px-4 py-3">ผู้รับบริการ</th>
                  <th className="px-4 py-3">คลินิก / หัตถการ</th>
                  <th className="px-4 py-3">ช่องทาง / MOPH</th>
                  <th className="px-4 py-3">สถานะ</th>
                  <th className="px-4 py-3 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {appointments.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-slate-900">
                        {formatThaiDate(a.appointmentDate)}
                      </div>
                      <div className="text-xs text-slate-600">
                        {a.startTime} – {a.endTime} น.
                      </div>
                      <div className="text-[11px] font-mono text-emerald-700">
                        {a.bookingCode}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-slate-900">
                        {a.patient.fullName}
                      </div>
                      <div className="text-xs font-mono text-slate-500">
                        {maskCID(a.patient.cid)}
                      </div>
                      <div className="text-xs text-slate-500">
                        {a.patient.phone} • {a.patient.healthRight}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-slate-900">
                        {a.service.name}
                      </div>
                      <div className="text-xs text-slate-500">{a.clinic.name}</div>
                      {a.symptoms && (
                        <div className="text-[11px] text-slate-400 mt-0.5 max-w-xs truncate">
                          อาการ: {a.symptoms}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 space-y-1">
                      <div>
                        <SourceBadge source={a.source} />
                      </div>
                      <div>
                        <MophSyncBadge status={a.mophSyncStatus} />
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <AppointmentStatusBadge status={a.status} />
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        {(a.status === "CONFIRMED" ||
                          a.status === "RESCHEDULED") && (
                          <>
                            <button
                              type="button"
                              onClick={() => updateStatus(a.id, "CHECKED_IN")}
                              className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium inline-flex items-center gap-1"
                            >
                              <CheckCircle className="w-3.5 h-3.5" />
                              เช็กอิน
                            </button>
                            <button
                              type="button"
                              onClick={() => openEmergencyReschedule(a)}
                              className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-medium inline-flex items-center gap-1"
                            >
                              <AlertTriangle className="w-3.5 h-3.5" />
                              เลื่อนฉุกเฉิน
                            </button>
                            <button
                              type="button"
                              onClick={() => updateStatus(a.id, "CANCELLED")}
                              className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-medium inline-flex items-center gap-1"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              ยกเลิก
                            </button>
                          </>
                        )}
                        {a.status === "CHECKED_IN" && (
                          <button
                            type="button"
                            onClick={() => updateStatus(a.id, "COMPLETED")}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                          >
                            เสร็จสิ้น
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Emergency Reschedule Modal */}
      {rescheduleTarget && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-2 text-amber-700 font-bold text-base">
              <AlertTriangle className="w-5 h-5" />
              เลื่อนนัดฉุกเฉิน & แจ้งเตือนทาง LINE
            </div>
            <div className="bg-slate-50 rounded-xl p-3 text-xs space-y-1">
              <div>
                <strong>รหัสนัด:</strong> {rescheduleTarget.bookingCode}
              </div>
              <div>
                <strong>ผู้ป่วย:</strong> {rescheduleTarget.patient.fullName}
              </div>
              <div>
                <strong>นัดเดิม:</strong>{" "}
                {formatThaiDate(rescheduleTarget.appointmentDate)} เวลา{" "}
                {rescheduleTarget.startTime} น.
              </div>
            </div>

            <form onSubmit={submitEmergencyReschedule} className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  เลือกช่วงเวลานัดหมายใหม่
                </label>
                <select
                  value={newSlotId}
                  onChange={(e) => setNewSlotId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  {availableSlots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {formatThaiDate(s.date)} • {s.startTime}–{s.endTime} น.
                      (ว่าง {s.availableQuota})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  เหตุผลการเลื่อนนัด (ส่งแจ้งผู้ป่วยใน LINE Flex Message)
                </label>
                <textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRescheduleTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                >
                  {submitting
                    ? "กำลังบันทึกและส่ง LINE..."
                    : "ยืนยันเลื่อนนัด & ส่งแจ้งเตือน LINE"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
