import Link from "next/link";
import {
  CalendarCheck,
  ShieldCheck,
  Smartphone,
  ArrowRight,
  RefreshCw,
  BellRing,
  Building2,
} from "lucide-react";

export default function HomePage() {
  return (
    <main className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-teal-50">
      <div className="max-w-5xl mx-auto px-4 py-12 sm:py-16">
        {/* Header */}
        <div className="text-center mb-12">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold mb-4">
            <Building2 className="w-4 h-4" />
            MOPH Appointment Data Hub Integrated
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
            DENTCC — ระบบนัดหมายทันตกรรมออนไลน์
          </h1>
          <p className="mt-3 text-slate-600 max-w-2xl mx-auto text-sm sm:text-base">
            ระบบจองคิวนัดหมายออนไลน์ผ่าน <strong>LINE Application (LIFF)</strong>{" "}
            แบ่งส่วนใช้งานชัดเจนระหว่าง <strong>ฝั่งคนนัด (ผู้รับบริการ)</strong> และ{" "}
            <strong>ฝั่งผู้นัด (เจ้าหน้าที่/ทันตแพทย์)</strong> พร้อมเชื่อมต่อแลกเปลี่ยนข้อมูล 2 ทางกับ{" "}
            <span className="text-emerald-700 font-medium">
              moph-appointment-cms.moph.go.th
            </span>
          </p>
        </div>

        {/* Two Portal Cards */}
        <div className="grid md:grid-cols-2 gap-6 mb-12">
          {/* Patient Portal Card */}
          <Link
            href="/liff"
            className="group relative bg-white rounded-2xl border border-slate-200 p-7 shadow-sm hover:shadow-lg hover:border-emerald-400 transition-all flex flex-col justify-between"
          >
            <div>
              <div className="w-12 h-12 rounded-xl bg-[#06C755]/15 text-[#06C755] flex items-center justify-center mb-5">
                <Smartphone className="w-6 h-6" />
              </div>
              <div className="flex items-center gap-2 mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#06C755]/10 text-[#059640]">
                  LINE LIFF (Mobile-First)
                </span>
              </div>
              <h2 className="text-xl font-bold text-slate-900">
                ฝั่งคนนัด (ผู้รับบริการ)
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                หน้าเว็บสำหรับเปิดผ่านแอป LINE เพื่อเลือกคลินิกทันตกรรม หัตถการ วัน-เวลาที่ว่าง
                กรอกข้อมูลยืนยันนัดทันที รับบัตรนัดดิจิทัลพร้อม QR Code และรับแจ้งเตือนผ่าน LINE Flex Message
              </p>
              <ul className="mt-4 space-y-1.5 text-xs text-slate-500">
                <li>• ตรวจสอบเลขบัตรประชาชน 13 หลักอัตโนมัติ</li>
                <li>• จองแล้วได้บัตรนัดยืนยันทันที (Instant Confirm)</li>
                <li>• ดูนัดหมายของฉัน เลื่อนนัด หรือยกเลิกนัดได้เอง</li>
              </ul>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-emerald-700 font-semibold text-sm">
              <span>เข้าสู่หน้าจองนัด (ฝั่งคนนัด)</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </div>
          </Link>

          {/* Staff Portal Card */}
          <Link
            href="/staff/login"
            className="group relative bg-white rounded-2xl border border-slate-200 p-7 shadow-sm hover:shadow-lg hover:border-teal-500 transition-all flex flex-col justify-between"
          >
            <div>
              <div className="w-12 h-12 rounded-xl bg-teal-600/15 text-teal-700 flex items-center justify-center mb-5">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div className="flex items-center gap-2 mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-700">
                  Staff Portal + Provider ID
                </span>
              </div>
              <h2 className="text-xl font-bold text-slate-900">
                ฝั่งผู้นัด (เจ้าหน้าที่ / ทันตแพทย์)
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                ระบบบริหารจัดการคิวนัดหมายรายวัน สร้างตารางเวรและโควตา เช็กอินผู้ป่วย
                ขอเลื่อนนัดฉุกเฉินพร้อมส่ง LINE แจ้งผู้ป่วย และซิงค์ข้อมูลกับ MOPH Appointment Data Hub
              </p>
              <ul className="mt-4 space-y-1.5 text-xs text-slate-500">
                <li>• เข้าสู่ระบบด้วยบัญชีภายใน (RBAC) หรือ Provider ID (MOPH)</li>
                <li>• เชื่อมต่อ 2 ทาง (Push / Pull) กับ MOPH Appointment Data Hub</li>
                <li>• สร้าง Slot แบบกลุ่ม และดูประวัติการส่งแจ้งเตือน LINE</li>
              </ul>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-teal-700 font-semibold text-sm">
              <span>เข้าสู่ระบบเจ้าหน้าที่ (ฝั่งผู้นัด)</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </div>
          </Link>
        </div>

        {/* Highlights */}
        <div className="grid sm:grid-cols-3 gap-4 text-sm">
          <div className="bg-white/80 rounded-xl border border-slate-200/80 p-4 flex items-start gap-3">
            <CalendarCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-800">Atomic Slot Quota</div>
              <p className="text-xs text-slate-500 mt-0.5">
                ตัดโควตาแบบ Transaction ป้องกันการจองซ้อนและคืนโควตาอัตโนมัติเมื่อยกเลิก
              </p>
            </div>
          </div>
          <div className="bg-white/80 rounded-xl border border-slate-200/80 p-4 flex items-start gap-3">
            <RefreshCw className="w-5 h-5 text-teal-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-800">MOPH Data Hub 2-Way</div>
              <p className="text-xs text-slate-500 mt-0.5">
                ส่งนัดจาก LINE ขึ้น MOPH และดึงนัดจากหมอพร้อมเข้ามาในตารางเดียวกัน
              </p>
            </div>
          </div>
          <div className="bg-white/80 rounded-xl border border-slate-200/80 p-4 flex items-start gap-3">
            <BellRing className="w-5 h-5 text-[#06C755] shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-800">LINE Flex Notification</div>
              <p className="text-xs text-slate-500 mt-0.5">
                ส่งบัตรนัด ยืนยันนัด แจ้งเตือนก่อนวันนัด และแจ้งเลื่อนนัดฉุกเฉินอัตโนมัติ
              </p>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
