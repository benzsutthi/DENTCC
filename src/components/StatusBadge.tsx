"use client";

export function AppointmentStatusBadge({ status }: { status: string }) {
  const styles: Record<string, { label: string; cls: string }> = {
    CONFIRMED: {
      label: "ยืนยันนัดแล้ว",
      cls: "bg-emerald-100 text-emerald-800 border-emerald-200",
    },
    CHECKED_IN: {
      label: "เช็กอินแล้ว",
      cls: "bg-sky-100 text-sky-800 border-sky-200",
    },
    COMPLETED: {
      label: "รับบริการแล้ว",
      cls: "bg-slate-100 text-slate-700 border-slate-200",
    },
    RESCHEDULED: {
      label: "เลื่อนนัดแล้ว",
      cls: "bg-amber-100 text-amber-800 border-amber-200",
    },
    CANCELLED: {
      label: "ยกเลิกนัด",
      cls: "bg-rose-100 text-rose-800 border-rose-200",
    },
  };
  const info = styles[status] || {
    label: status,
    cls: "bg-slate-100 text-slate-700 border-slate-200",
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${info.cls}`}
    >
      {info.label}
    </span>
  );
}

export function SourceBadge({ source }: { source: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    LINE_LIFF: {
      label: "LINE LIFF",
      cls: "bg-[#06C755]/15 text-[#048a3b]",
    },
    MOPH_HUB: {
      label: "MOPH / หมอพร้อม",
      cls: "bg-teal-100 text-teal-800",
    },
    STAFF_PORTAL: {
      label: "เจ้าหน้าที่ลงนัด",
      cls: "bg-indigo-100 text-indigo-800",
    },
  };
  const info = map[source] || {
    label: source,
    cls: "bg-slate-100 text-slate-700",
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ${info.cls}`}
    >
      {info.label}
    </span>
  );
}

export function MophSyncBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    SYNCED: {
      label: "MOPH Synced",
      cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
    },
    PENDING: {
      label: "รอซิงค์ MOPH",
      cls: "bg-amber-50 text-amber-700 border-amber-200",
    },
    FAILED: {
      label: "ซิงค์ไม่สำเร็จ",
      cls: "bg-rose-50 text-rose-700 border-rose-200",
    },
  };
  const info = map[status] || {
    label: status,
    cls: "bg-slate-50 text-slate-600 border-slate-200",
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${info.cls}`}
    >
      {info.label}
    </span>
  );
}
