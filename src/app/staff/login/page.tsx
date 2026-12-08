"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ShieldCheck,
  KeyRound,
  User,
  ArrowLeft,
  AlertCircle,
  Loader2,
  ExternalLink,
} from "lucide-react";

export default function StaffLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("admin1234");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLocalLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "เข้าสู่ระบบไม่สำเร็จ");
        return;
      }
      router.push("/staff");
      router.refresh();
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-teal-950 to-emerald-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden">
        <div className="bg-gradient-to-r from-teal-700 to-emerald-700 p-6 text-white">
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-xs text-emerald-100 hover:text-white mb-3"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            กลับหน้าหลัก
          </Link>
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold">DENTCC Staff Portal</h1>
              <p className="text-xs text-emerald-100">
                ระบบจัดการนัดหมายฝั่งผู้นัด • MOPH Connected
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {error && (
            <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* MOPH Provider ID SSO */}
          <div>
            <a
              href="/api/auth/provider-id"
              className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition"
            >
              <ShieldCheck className="w-5 h-5" />
              เข้าสู่ระบบด้วย PROVIDER ID (MOPH)
              <ExternalLink className="w-4 h-4 opacity-80" />
            </a>
            <p className="text-[11px] text-center text-slate-500 mt-1.5">
              เชื่อมโยงมาตรฐานเดียวกับ moph-appointment-cms.moph.go.th (โหมด Sandbox พร้อมทดสอบทันที)
            </p>
          </div>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-200" />
            <span className="shrink mx-3 text-xs text-slate-400">
              หรือเข้าสู่ระบบด้วยบัญชีภายใน
            </span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          {/* Local Username / Password */}
          <form onSubmit={handleLocalLogin} className="space-y-3.5">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                ชื่อผู้ใช้งาน (Username)
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                  required
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                รหัสผ่าน (Password)
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              เข้าสู่ระบบเจ้าหน้าที่
            </button>
          </form>

          {/* Demo Accounts Box */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-[11px] text-slate-600 space-y-1">
            <div className="font-semibold text-slate-800">บัญชีสำหรับทดสอบระบบ:</div>
            <div>• Admin: <code className="font-mono">admin</code> / <code className="font-mono">admin1234</code></div>
            <div>• ทันตแพทย์: <code className="font-mono">dr.somchai</code> / <code className="font-mono">dentist1234</code></div>
            <div>• เจ้าหน้าที่จุดนัด: <code className="font-mono">staff01</code> / <code className="font-mono">staff1234</code></div>
          </div>
        </div>
      </div>
    </div>
  );
}
