"use client";

import { useEffect, useState } from "react";
import { Plus, CalendarClock, Lock, Unlock } from "lucide-react";
import { formatThaiDate } from "@/lib/validators";

interface SlotRow {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  maxQuota: number;
  bookedCount: number;
  status: string;
  clinic: { id: string; name: string };
  dentist?: { id: string; fullName: string } | null;
}

interface ClinicOption {
  id: string;
  name: string;
}

interface DentistOption {
  id: string;
  fullName: string;
}

export default function StaffSlotsPage() {
  const [slots, setSlots] = useState<SlotRow[]>([]);
  const [clinics, setClinics] = useState<ClinicOption[]>([]);
  const [dentists, setDentists] = useState<DentistOption[]>([]);
  const [loading, setLoading] = useState(true);

  // Bulk generator form
  const today = new Date().toISOString().slice(0, 10);
  const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const [clinicId, setClinicId] = useState("");
  const [dentistId, setDentistId] = useState("");
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(nextWeek);
  const [maxQuota, setMaxQuota] = useState(4);
  const [skipWeekends, setSkipWeekends] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch("/api/staff/slots");
      const data = await res.json();
      setSlots(data.slots || []);
      setClinics(data.clinics || []);
      setDentists(data.dentists || []);
      if (!clinicId && data.clinics?.length > 0) setClinicId(data.clinics[0].id);
      if (!dentistId && data.dentists?.length > 0)
        setDentistId(data.dentists[0].id);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setGenerating(true);
    setMessage(null);
    try {
      const res = await fetch("/api/staff/slots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clinicId,
          dentistId: dentistId || null,
          startDate,
          endDate,
          skipWeekends,
          timeBlocks: [
            { startTime: "08:30", endTime: "09:30", maxQuota },
            { startTime: "09:30", endTime: "10:30", maxQuota },
            { startTime: "10:30", endTime: "11:30", maxQuota },
            { startTime: "13:00", endTime: "14:00", maxQuota },
            { startTime: "14:00", endTime: "15:00", maxQuota },
          ],
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setMessage(
          `สร้างตารางเวรสำเร็จ ${data.createdCount} ช่วงเวลา (ข้ามช่วงที่มีอยู่แล้ว ${data.skippedCount} ช่วง)`
        );
        await load();
      } else {
        setMessage(data.error || "เกิดข้อผิดพลาด");
      }
    } finally {
      setGenerating(false);
    }
  }

  async function toggleStatus(slot: SlotRow) {
    const nextStatus = slot.status === "OPEN" ? "CLOSED" : "OPEN";
    const res = await fetch("/api/staff/slots", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: slot.id, status: nextStatus }),
    });
    if (res.ok) await load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          จัดการตารางเวรและโควตา (Slots)
        </h1>
        <p className="text-sm text-slate-500">
          กำหนดช่วงเวลาเปิดรับนัดออนไลน์ โควตาต่อรอบ และเปิด-ปิดรอบนัดสำหรับวันหยุด
        </p>
      </div>

      {/* Bulk Generator */}
      <form
        onSubmit={handleGenerate}
        className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4"
      >
        <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
          <CalendarClock className="w-4 h-4 text-emerald-600" />
          สร้างช่วงเวลานัดแบบกลุ่ม (Bulk Slot Generator)
        </div>

        {message && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-3 text-xs font-medium">
            {message}
          </div>
        )}

        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">
              คลินิก
            </label>
            <select
              value={clinicId}
              onChange={(e) => setClinicId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
            >
              {clinics.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">
              ทันตแพทย์
            </label>
            <select
              value={dentistId}
              onChange={(e) => setDentistId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
            >
              <option value="">ไม่ระบุ</option>
              {dentists.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fullName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">
              ตั้งแต่วันที่
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">
              ถึงวันที่
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">
              โควตาต่อช่วงเวลา
            </label>
            <input
              type="number"
              min={1}
              max={30}
              value={maxQuota}
              onChange={(e) => setMaxQuota(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={skipWeekends}
              onChange={(e) => setSkipWeekends(e.target.checked)}
              className="rounded border-slate-300"
            />
            ข้ามวันเสาร์–อาทิตย์อัตโนมัติ
          </label>

          <button
            type="submit"
            disabled={generating || !clinicId}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            {generating ? "กำลังสร้าง..." : "สร้างช่วงเวลานัด"}
          </button>
        </div>
      </form>

      {/* Slots Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-400">
            กำลังโหลดตารางเวลา...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">วันที่</th>
                  <th className="px-4 py-3">เวลา</th>
                  <th className="px-4 py-3">คลินิก / ทันตแพทย์</th>
                  <th className="px-4 py-3">จองแล้ว / โควตา</th>
                  <th className="px-4 py-3">สถานะ</th>
                  <th className="px-4 py-3 text-right">เปิด/ปิดรับนัด</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {slots.slice(0, 60).map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {formatThaiDate(s.date)}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {s.startTime} – {s.endTime} น.
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {s.clinic.name}
                      </div>
                      <div className="text-xs text-slate-500">
                        {s.dentist?.fullName || "ไม่ระบุทันตแพทย์"}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-slate-900">
                        {s.bookedCount}
                      </span>{" "}
                      / {s.maxQuota}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          s.status === "OPEN"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {s.status === "OPEN" ? "เปิดรับนัด" : "ปิดรับนัด"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleStatus(s)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 ${
                          s.status === "OPEN"
                            ? "bg-slate-100 hover:bg-slate-200 text-slate-700"
                            : "bg-emerald-100 hover:bg-emerald-200 text-emerald-800"
                        }`}
                      >
                        {s.status === "OPEN" ? (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            ปิดรอบนี้
                          </>
                        ) : (
                          <>
                            <Unlock className="w-3.5 h-3.5" />
                            เปิดรับนัด
                          </>
                        )}
                      </button>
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
