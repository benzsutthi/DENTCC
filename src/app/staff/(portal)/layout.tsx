"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  CalendarDays,
  Clock,
  RefreshCw,
  Bell,
  LogOut,
  ShieldCheck,
  Smartphone,
} from "lucide-react";

interface StaffUser {
  userId: string;
  username: string;
  fullName: string;
  role: string;
  providerId?: string | null;
  authMethod: string;
}

export default function StaffPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<StaffUser | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => {
        if (!res.ok) {
          router.replace("/staff/login");
          return null;
        }
        return res.json();
      })
      .then((data) => {
        if (data?.user) setUser(data.user);
      })
      .finally(() => setChecking(false));
  }, [router]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/staff/login");
  }

  const navItems = [
    { href: "/staff", label: "ภาพรวมวันนี้", icon: LayoutDashboard },
    { href: "/staff/appointments", label: "รายการนัดหมาย", icon: CalendarDays },
    { href: "/staff/slots", label: "ตารางเวร & โควตา", icon: Clock },
    { href: "/staff/moph", label: "เชื่อมต่อ MOPH Hub", icon: RefreshCw },
    { href: "/staff/notifications", label: "แจ้งเตือน LINE", icon: Bell },
  ];

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        กำลังตรวจสอบสิทธิ์การเข้าใช้งาน...
      </div>
    );
  }

  if (!user) return null;

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col md:flex-row">
      {/* Sidebar */}
      <aside className="w-full md:w-64 bg-slate-900 text-slate-100 flex flex-col shrink-0">
        <div className="p-5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="font-bold text-sm tracking-tight">DENTCC Portal</div>
              <div className="text-[11px] text-emerald-400">
                ฝั่งผู้นัด • MOPH Connected
              </div>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/staff"
                ? pathname === "/staff"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                  active
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          <div className="pt-4 mt-4 border-t border-slate-800">
            <Link
              href="/liff"
              className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-medium text-emerald-300 hover:bg-slate-800 transition"
            >
              <Smartphone className="w-4 h-4" />
              <span>เปิดดูฝั่งคนนัด (LINE LIFF)</span>
            </Link>
          </div>
        </nav>

        <div className="p-4 border-t border-slate-800 bg-slate-950/40">
          <div className="text-xs font-semibold text-white truncate">
            {user.fullName}
          </div>
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-emerald-300 font-mono text-[10px]">
              {user.role}
            </span>
            <span>
              {user.authMethod === "PROVIDER_ID" ? "Provider ID" : "Local"}
            </span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-rose-700 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            ออกจากระบบ
          </button>
        </div>
      </aside>

      {/* Main Area */}
      <main className="flex-1 p-5 md:p-8 overflow-x-auto">
        <div className="max-w-6xl mx-auto">{children}</div>
      </main>
    </div>
  );
}
