"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Stethoscope,
  UserCheck,
  AlertCircle,
  Loader2,
} from "lucide-react";
import { useLiff } from "@/components/liff/LiffProvider";
import {
  HEALTH_RIGHTS,
  formatThaiDate,
  validateThaiCID,
} from "@/lib/validators";

interface ServiceItem {
  id: string;
  code: string;
  name: string;
  durationMinutes: number;
  description?: string | null;
}

interface ClinicItem {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  services: ServiceItem[];
}

interface SlotItem {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  maxQuota: number;
  bookedCount: number;
  availableQuota: number;
  dentist?: { id: string; fullName: string } | null;
}

export default function LiffBookPage() {
  const router = useRouter();
  const { profile } = useLiff();

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [clinics, setClinics] = useState<ClinicItem[]>([]);
  const [selectedClinicId, setSelectedClinicId] = useState("");
  const [selectedServiceId, setSelectedServiceId] = useState("");

  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedSlotId, setSelectedSlotId] = useState("");

  // Patient form
  const [cid, setCid] = useState("1100702483912");
  const [fullName, setFullName] = useState("นางสาวสมหญิง ใจงาม");
  const [phone, setPhone] = useState("0812345678");
  const [healthRight, setHealthRight] = useState<string>(HEALTH_RIGHTS[0]);
  const [symptoms, setSymptoms] = useState("");

  const [loadingClinics, setLoadingClinics] = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/clinics")
      .then((r) => r.json())
      .then((data) => {
        const list: ClinicItem[] = data.clinics || [];
        setClinics(list);
        if (list.length > 0) {
          setSelectedClinicId(list[0].id);
          if (list[0].services.length > 0) {
            setSelectedServiceId(list[0].services[0].id);
          }
        }
      })
      .finally(() => setLoadingClinics(false));
  }, []);

  useEffect(() => {
    if (!selectedClinicId) return;
    setLoadingSlots(true);
    fetch(`/api/slots?clinicId=${encodeURIComponent(selectedClinicId)}`)
      .then((r) => r.json())
      .then((data) => {
        const list: SlotItem[] = data.slots || [];
        setSlots(list);
        const dates = Array.from(new Set(list.map((s) => s.date)));
        if (dates.length > 0) {
          setSelectedDate((prev) => (dates.includes(prev) ? prev : dates[0]));
        } else {
          setSelectedDate("");
        }
        setSelectedSlotId("");
      })
      .finally(() => setLoadingSlots(false));
  }, [selectedClinicId]);

  const selectedClinic = clinics.find((c) => c.id === selectedClinicId);
  const selectedService = selectedClinic?.services.find(
    (s) => s.id === selectedServiceId
  );
  const availableDates = Array.from(new Set(slots.map((s) => s.date))).slice(
    0,
    14
  );
  const slotsForDate = slots.filter((s) => s.date === selectedDate);
  const selectedSlot = slots.find((s) => s.id === selectedSlotId);

  const cidClean = cid.replace(/\D/g, "");
  const cidValid = validateThaiCID(cidClean);

  async function handleConfirmBooking() {
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clinicId: selectedClinicId,
          serviceId: selectedServiceId,
          slotId: selectedSlotId,
          cid: cidClean,
          fullName,
          phone,
          healthRight,
          symptoms,
          lineUserId: profile.userId,
          lineDisplayName: profile.displayName,
          source: "LINE_LIFF",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "ไม่สามารถจองนัดหมายได้");
        return;
      }
      router.push(`/liff/appointments/${data.appointment.id}?new=1`);
    } catch {
      setError("เกิดข้อผิดพลาดในการเชื่อมต่อ กรุณาลองใหม่");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Stepper Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm">
        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 mb-2">
          <span>ขั้นตอนที่ {step} / 4</span>
          <span className="text-emerald-700">
            {step === 1 && "เลือกคลินิกและหัตถการ"}
            {step === 2 && "เลือกวันและเวลานัด"}
            {step === 3 && "ข้อมูลผู้รับบริการ"}
            {step === 4 && "ตรวจสอบและยืนยัน"}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {[1, 2, 3, 4].map((s) => (
            <div
              key={s}
              className={`h-1.5 rounded-full transition-colors ${
                s <= step ? "bg-emerald-600" : "bg-slate-200"
              }`}
            />
          ))}
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* STEP 1: Clinic & Service */}
      {step === 1 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
          <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
            <Stethoscope className="w-4 h-4 text-emerald-600" />
            เลือกคลินิกและบริการทันตกรรม
          </div>

          {loadingClinics ? (
            <div className="py-8 text-center text-xs text-slate-400">
              กำลังโหลดรายการคลินิก...
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-700">
                  คลินิก / แผนก
                </label>
                <div className="space-y-2">
                  {clinics.map((c) => {
                    const active = c.id === selectedClinicId;
                    return (
                      <button
                        type="button"
                        key={c.id}
                        onClick={() => {
                          setSelectedClinicId(c.id);
                          setSelectedServiceId(c.services[0]?.id || "");
                        }}
                        className={`w-full text-left p-3 rounded-xl border transition ${
                          active
                            ? "border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500"
                            : "border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        <div className="font-semibold text-sm text-slate-900">
                          {c.name}
                        </div>
                        {c.description && (
                          <div className="text-xs text-slate-500 mt-0.5">
                            {c.description}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedClinic && (
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-slate-700">
                    หัตถการ / บริการที่ต้องการนัด
                  </label>
                  <div className="space-y-2">
                    {selectedClinic.services.map((srv) => {
                      const active = srv.id === selectedServiceId;
                      return (
                        <button
                          type="button"
                          key={srv.id}
                          onClick={() => setSelectedServiceId(srv.id)}
                          className={`w-full text-left p-3 rounded-xl border transition flex items-center justify-between ${
                            active
                              ? "border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500"
                              : "border-slate-200 hover:border-slate-300"
                          }`}
                        >
                          <div>
                            <div className="font-semibold text-sm text-slate-900">
                              {srv.name}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              ใช้เวลาประมาณ {srv.durationMinutes} นาที
                            </div>
                          </div>
                          {active && (
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={!selectedClinicId || !selectedServiceId}
                onClick={() => setStep(2)}
                className="w-full py-3 rounded-xl bg-emerald-600 text-white font-semibold text-sm hover:bg-emerald-700 disabled:opacity-50 flex items-center justify-center gap-1"
              >
                ถัดไป: เลือกวัน-เวลา
                <ChevronRight className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      )}

      {/* STEP 2: Date & Time Slot */}
      {step === 2 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
          <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
            <Clock className="w-4 h-4 text-emerald-600" />
            เลือกวันที่และช่วงเวลาที่ว่าง
          </div>

          {loadingSlots ? (
            <div className="py-8 text-center text-xs text-slate-400">
              กำลังโหลดตารางเวลาว่าง...
            </div>
          ) : availableDates.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              ยังไม่มีช่วงเวลาว่างสำหรับคลินิกนี้
            </div>
          ) : (
            <>
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-2">
                  เลือกวันที่
                </label>
                <div className="flex gap-2 overflow-x-auto pb-2">
                  {availableDates.map((d) => {
                    const active = d === selectedDate;
                    return (
                      <button
                        type="button"
                        key={d}
                        onClick={() => {
                          setSelectedDate(d);
                          setSelectedSlotId("");
                        }}
                        className={`shrink-0 px-3 py-2 rounded-xl border text-xs font-semibold transition ${
                          active
                            ? "bg-emerald-600 text-white border-emerald-600"
                            : "bg-white text-slate-700 border-slate-200 hover:border-emerald-300"
                        }`}
                      >
                        {formatThaiDate(d)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-2">
                  ช่วงเวลาที่เปิดรับนัด ({formatThaiDate(selectedDate)})
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {slotsForDate.map((slot) => {
                    const isFull = slot.availableQuota <= 0;
                    const active = slot.id === selectedSlotId;
                    return (
                      <button
                        type="button"
                        key={slot.id}
                        disabled={isFull}
                        onClick={() => setSelectedSlotId(slot.id)}
                        className={`p-3 rounded-xl border text-left transition ${
                          isFull
                            ? "bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed"
                            : active
                            ? "bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500"
                            : "bg-white border-slate-200 hover:border-emerald-300"
                        }`}
                      >
                        <div className="font-bold text-sm text-slate-900">
                          {slot.startTime} – {slot.endTime} น.
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {slot.dentist?.fullName || "ทันตแพทย์ประจำเวร"}
                        </div>
                        <div
                          className={`mt-1 text-[11px] font-semibold ${
                            isFull ? "text-rose-500" : "text-emerald-700"
                          }`}
                        >
                          {isFull
                            ? "คิวเต็มแล้ว"
                            : `ว่าง ${slot.availableQuota} / ${slot.maxQuota} คิว`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="px-4 py-3 rounded-xl border border-slate-200 text-slate-700 text-sm font-medium flex items-center gap-1"
            >
              <ChevronLeft className="w-4 h-4" />
              ย้อนกลับ
            </button>
            <button
              type="button"
              disabled={!selectedSlotId}
              onClick={() => setStep(3)}
              className="flex-1 py-3 rounded-xl bg-emerald-600 text-white font-semibold text-sm hover:bg-emerald-700 disabled:opacity-50 flex items-center justify-center gap-1"
            >
              ถัดไป: กรอกข้อมูลผู้ป่วย
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Patient Information */}
      {step === 3 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3.5">
          <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
            <UserCheck className="w-4 h-4 text-emerald-600" />
            ข้อมูลผู้รับบริการ (สำหรับส่งต่อ MOPH)
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">
              เลขบัตรประชาชน 13 หลัก *
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={13}
              value={cid}
              onChange={(e) => setCid(e.target.value.replace(/\D/g, ""))}
              placeholder="กรอกตัวเลข 13 หลัก"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            {cidClean.length > 0 && (
              <p
                className={`text-[11px] mt-1 ${
                  cidValid ? "text-emerald-700" : "text-rose-600"
                }`}
              >
                {cidValid
                  ? "✓ เลขบัตรประชาชนถูกต้องตามมาตรฐาน"
                  : "✕ เลขบัตรประชาชนไม่ถูกต้อง (ตรวจสอบ Checksum 13 หลัก)"}
              </p>
            )}
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">
              ชื่อ-นามสกุล *
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="เช่น นายสมชาย ใจดี"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">
              เบอร์โทรศัพท์ติดต่อ *
            </label>
            <input
              type="tel"
              maxLength={10}
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
              placeholder="08XXXXXXXX"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">
              สิทธิการรักษา
            </label>
            <select
              value={healthRight}
              onChange={(e) => setHealthRight(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {HEALTH_RIGHTS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">
              อาการเบื้องต้น / หมายเหตุ (ถ้ามี)
            </label>
            <textarea
              rows={2}
              value={symptoms}
              onChange={(e) => setSymptoms(e.target.value)}
              placeholder="เช่น ปวดฟันกรามล่างซ้าย, แพ้ยา..."
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="px-4 py-3 rounded-xl border border-slate-200 text-slate-700 text-sm font-medium flex items-center gap-1"
            >
              <ChevronLeft className="w-4 h-4" />
              ย้อนกลับ
            </button>
            <button
              type="button"
              disabled={!cidValid || fullName.trim().length < 2 || phone.length < 9}
              onClick={() => setStep(4)}
              className="flex-1 py-3 rounded-xl bg-emerald-600 text-white font-semibold text-sm hover:bg-emerald-700 disabled:opacity-50 flex items-center justify-center gap-1"
            >
              ตรวจสอบข้อมูล
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Review & Instant Confirm */}
      {step === 4 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
          <div className="font-bold text-slate-900 text-sm">
            ตรวจสอบรายละเอียดก่อนยืนยันนัดหมาย
          </div>

          <div className="bg-slate-50 rounded-xl p-3.5 space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">คลินิก</span>
              <span className="font-semibold text-slate-900 text-right">
                {selectedClinic?.name}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">บริการ</span>
              <span className="font-semibold text-slate-900 text-right">
                {selectedService?.name}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">วัน-เวลานัด</span>
              <span className="font-semibold text-emerald-700 text-right">
                {formatThaiDate(selectedDate)} • {selectedSlot?.startTime}–
                {selectedSlot?.endTime} น.
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">ทันตแพทย์</span>
              <span className="font-medium text-slate-900 text-right">
                {selectedSlot?.dentist?.fullName || "ทันตแพทย์ประจำเวร"}
              </span>
            </div>
            <hr className="border-slate-200" />
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">ผู้รับบริการ</span>
              <span className="font-semibold text-slate-900">{fullName}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">เลขบัตรประชาชน</span>
              <span className="font-mono text-slate-800">{cidClean}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">เบอร์โทร</span>
              <span className="text-slate-800">{phone}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">สิทธิการรักษา</span>
              <span className="text-slate-800">{healthRight}</span>
            </div>
          </div>

          <div className="text-[11px] text-slate-500 bg-emerald-50 border border-emerald-100 rounded-xl p-3">
            เมื่อกดยืนยัน ระบบจะออกบัตรนัดทันที ส่ง LINE Flex Message แจ้งเตือน
            และส่งข้อมูลเข้าสู่ MOPH Appointment Data Hub อัตโนมัติ
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setStep(3)}
              className="px-4 py-3 rounded-xl border border-slate-200 text-slate-700 text-sm font-medium"
            >
              แก้ไข
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirmBooking}
              className="flex-1 py-3 rounded-xl bg-[#06C755] text-white font-bold text-sm hover:bg-[#05a847] disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  กำลังยืนยันนัด...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  ยืนยันการนัดหมายทันที
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
