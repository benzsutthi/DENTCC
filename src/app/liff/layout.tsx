"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarPlus, Home, ClipboardList, ArrowLeft } from "lucide-react";
import { LiffProvider, useLiff } from "@/components/liff/LiffProvider";

function LiffShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { isDemoMode, profile } = useLiff();

  const navItems = [
    { href: "/liff", label: "หน้าหลัก", icon: Home },
    { href: "/liff/book", label: "จองนัดใหม่", icon: CalendarPlus },
    { href: "/liff/appointments", label: "นัดของฉัน", icon: ClipboardList },
  ];

  return (
    <div className="min-h-screen bg-slate-100 flex justify-center">
      <div className="w-full max-w-md bg-slate-50 min-h-screen shadow-xl flex flex-col relative pb-20">
        {/* Top Bar */}
        <header className="bg-emerald-700 text-white px-4 pt-4 pb-3 sticky top-0 z-20 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Link
                href="/"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 transition"
                title="กลับหน้าเลือกพอร์ทัล"
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
              <div>
                <div className="text-sm font-bold leading-tight">
                  DENTCC ทันตกรรมออนไลน์
                </div>
                <div className="text-[11px] text-emerald-100">
                  LINE Appointment • MOPH Connected
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs font-medium truncate max-w-[130px]">
                {profile.displayName}
              </div>
              {isDemoMode && (
                <span className="inline-block text-[10px] px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-100 border border-amber-300/30">
                  LINE Demo Mode
                </span>
              )}
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 p-4">{children}</main>

        {/* Bottom Tab Navigation */}
        <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md bg-white border-t border-slate-200 px-2 py-2 grid grid-cols-3 z-20">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/liff"
                ? pathname === "/liff"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center py-1 rounded-xl text-xs font-medium transition ${
                  active
                    ? "text-emerald-700 bg-emerald-50"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Icon className="w-5 h-5 mb-0.5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

export default function LiffLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <LiffProvider>
      <LiffShell>{children}</LiffShell>
    </LiffProvider>
  );
}
