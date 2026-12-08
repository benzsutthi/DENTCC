"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Clock, Search, ChevronRight, CalendarPlus } from "lucide-react";
import { useLiff } from "@/components/liff/LiffProvider";
import {
  AppointmentStatusBadge,
  MophSyncBadge,
} from "@/components/StatusBadge";
import { formatThaiDate } from "@/lib/validators";

interface AppointmentRow {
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

export default function LiffMyAppointmentsPage() {
  const { ready, profile } = useLiff();
  const [appointments, setAppointments] = useState<AppointmentRow[]>([]);
  const [cidSearch, setCidSearch] = useState("");
  const [loading, setLoading] = useState(true);

  async function fetchList(params: { lineUserId?: string; cid?: string }) {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (params.lineUserId) qs.set("lineUserId", params.lineUserId);
      if (params.cid) qs.set("cid", params.cid);
      const res = await fetch(`/api/appointments/my?${qs.toString()}`);
      const data = await res.json();
      setAppointments(data.appointments || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!ready) return;
    fetchList({ lineUserId: profile.userId });
  }, [ready, profile.userId]);

  function handleSearchCid(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = cidSearch.replace(/\D/g, "");
    if (cleaned.length === 13) {
      fetchList({ cid: cleaned });
    } else {
      fetchList({ lineUserId: profile.userId });
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-base font-bold text-slate-900">นัดหมายของฉัน</h1>
        <Link
          href="/liff/book"
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
        >
          <CalendarPlus className="w-3.5 h-3.5" />
          จองเพิ่ม
        </Link>
      </div>

      {/* Optional CID Lookup */}
      <form onSubmit={handleSearchCid} className="flex gap-2">
        <input
          type="text"
          maxLength={13}
          value={cidSearch}
          onChange={(e) => setCidSearch(e.target.value.replace(/\D/g, ""))}
          placeholder="ค้นหาด้วยเลขบัตรประชาชน 13 หลัก (ถ้าจองช่องทางอื่น)"
          className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
        <button
          type="submit"
          className="px-3 py-2 rounded-xl bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1"
        >
          <Search className="w-3.5 h-3.5" />
          ค้นหา
        </button>
      </form>

      {loading ? (
        <div className="py-10 text-center text-xs text-slate-400">
          กำลังโหลดรายการนัดหมาย...
        </div>
      ) : appointments.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
          <p className="text-sm text-slate-600 font-medium">ไม่พบรายการนัดหมาย</p>
          <p className="text-xs text-slate-400 mt-1">
            กดจองนัดหมายใหม่เพื่อรับคิวทันตกรรมออนไลน์
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {appointments.map((appt) => (
            <Link
              key={appt.id}
              href={`/liff/appointments/${appt.id}`}
              className="block bg-white rounded-2xl border border-slate-200 p-4 shadow-sm hover:border-emerald-400 transition"
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-xs font-bold text-emerald-800">
                  {appt.bookingCode}
                </span>
                <AppointmentStatusBadge status={appt.status} />
              </div>
              <div className="font-semibold text-sm text-slate-900">
                {appt.service.name}
              </div>
              <div className="text-xs text-slate-500">{appt.clinic.name}</div>
              <div className="mt-2.5 flex items-center justify-between text-xs text-slate-700">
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
    </div>
  );
}
