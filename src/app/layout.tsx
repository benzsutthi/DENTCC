import type { Metadata } from "next";
import { Noto_Sans_Thai } from "next/font/google";
import "./globals.css";

const notoSansThai = Noto_Sans_Thai({
  subsets: ["thai", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-noto-thai",
});

export const metadata: Metadata = {
  title: "DENTCC — ระบบนัดหมายทันตกรรมออนไลน์ผ่าน LINE เชื่อมต่อ MOPH Appointment",
  description:
    "ระบบนัดหมายออนไลน์ผ่าน LINE LIFF แยกฝั่งคนนัดและฝั่งผู้นัด เชื่อมต่อ MOPH Appointment Data Hub กระทรวงสาธารณสุข",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="th" className={notoSansThai.variable}>
      <body className="font-sans min-h-screen">{children}</body>
    </html>
  );
}
