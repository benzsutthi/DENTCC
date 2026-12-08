# DENTCC — ระบบนัดหมายทันตกรรมออนไลน์ผ่าน LINE เชื่อมต่อ MOPH Appointment Data Hub

ระบบนัดหมายออนไลน์สำหรับแผนก/คลินิกทันตกรรมของโรงพยาบาล (รองรับขยายหลายคลินิก) แบ่งส่วนติดต่อผู้ใช้งาน (UI) ชัดเจนเป็น 2 ฝั่ง พร้อมเชื่อมต่อแลกเปลี่ยนข้อมูล 2 ทางกับ **MOPH Appointment Data Hub** (`https://moph-appointment-cms.moph.go.th/login`)

## ความสามารถหลัก

### 1. ฝั่งคนนัด — Patient Web UI (`/liff/*`)
- **Mobile-first LINE LIFF**: รองรับเปิดผ่านแอป LINE โดยตรง และมี **LINE Demo Mode** อัตโนมัติเมื่อเปิดบนเบราว์เซอร์ปกติเพื่อทดสอบได้ทันที
- **จองนัด 4 ขั้นตอน**: เลือกคลินิก/หัตถการ → เลือกวัน-เวลาว่าง (แสดงโควตาคงเหลือจริง) → กรอกข้อมูลผู้ป่วยพร้อมตรวจสอบ **เลขบัตรประชาชน 13 หลัก (Thai CID Checksum)** → ยืนยันนัดทันที (Instant Confirm)
- **บัตรนัดดิจิทัล + QR Code**: แสดงรหัสนัด, QR Code สำหรับเช็กอิน, เลขบัตรประชาชนแบบ PDPA-masked และสถานะซิงค์ MOPH
- **นัดหมายของฉัน**: ดูรายการนัดทั้งหมด ค้นหาด้วยเลขบัตรประชาชน และยกเลิกนัดคืนโควตาอัตโนมัติ
- **LINE Flex Message**: ส่งแจ้งเตือนยืนยันนัด, แจ้งเตือนก่อนวันนัด, แจ้งเลื่อนนัดฉุกเฉิน และแจ้งยกเลิกนัด

### 2. ฝั่งผู้นัด / เจ้าหน้าที่ — Staff Web Portal (`/staff/*`)
- **Dual Authentication**: รองรับทั้งบัญชีภายใน (RBAC: `ADMIN` / `DENTIST` / `STAFF`) และ **เข้าสู่ระบบด้วย Provider ID (MOPH OAuth2)**
- **Dashboard รายวัน**: สรุปยอดนัดวันนี้ แยกตามช่องทาง (`LINE LIFF` / `MOPH / หมอพร้อม` / `เจ้าหน้าที่ลงนัด`), อัตราการใช้งานโควตา และปุ่มเช็กอินด่วน
- **จัดการนัดหมาย & เลื่อนนัดฉุกเฉิน**: ค้นหา/กรองรายการ, เช็กอิน, เสร็จสิ้น, ยกเลิก และ **เลื่อนนัดฉุกเฉิน** พร้อมส่ง LINE แจ้งผู้ป่วยทันที
- **ตารางเวร & โควตา (Slots)**: สร้างช่วงเวลานัดแบบกลุ่ม (Bulk Slot Generator) และเปิด/ปิดรอบนัด
- **ศูนย์เชื่อมต่อ MOPH Appointment Data Hub (`/staff/moph`)**: ตั้งค่า `hcode`, โหมด `SANDBOX` / `LIVE`, Base URL, Token, ทดสอบการเชื่อมต่อ, Pull นัดจากหมอพร้อม/MOPH, Push นัดค้างส่ง และดู Sync Logs พร้อม Retry
- **แจ้งเตือน LINE (`/staff/notifications`)**: ดูประวัติการส่ง Flex Message และกดส่งแจ้งเตือนนัดวันพรุ่งนี้ได้ทันที (หรือเรียกผ่าน Cron `POST /api/cron/reminders`)

## การติดตั้งและเริ่มใช้งาน

```bash
# 1. ติดตั้ง dependencies
npm install

# 2. คัดลอกไฟล์ตั้งค่า
cp .env.example .env

# 3. สร้างฐานข้อมูลและเพิ่มข้อมูลตัวอย่าง
npm run db:setup

# 4. เริ่มต้น Dev Server
npm run dev
```

เปิดใช้งานได้ที่:
- หน้าเลือกพอร์ทัล: `http://localhost:3000`
- ฝั่งคนนัด (LINE LIFF): `http://localhost:3000/liff`
- ฝั่งผู้นัด (Staff Portal): `http://localhost:3000/staff/login`

## บัญชีทดสอบ (Seed Data)
- **Admin**: `admin` / `admin1234`
- **ทันตแพทย์**: `dr.somchai` / `dentist1234`
- **เจ้าหน้าที่จุดนัด**: `staff01` / `staff1234`
- **Provider ID (Sandbox)**: กดปุ่ม "เข้าสู่ระบบด้วย PROVIDER ID (MOPH)" ในหน้า Login

## การเชื่อมต่อ Production (LINE & MOPH)
1. **LINE LIFF & Messaging API**: ตั้งค่า `NEXT_PUBLIC_LIFF_ID`, `LINE_MODE="LIVE"`, `LINE_CHANNEL_ACCESS_TOKEN` ใน `.env` หรือหน้า `/staff/moph`
2. **MOPH Appointment Data Hub**: ตั้งค่า `MOPH_MODE="LIVE"`, `MOPH_HOSPITAL_CODE` (5 หลัก), `MOPH_API_BASE_URL`, `MOPH_API_TOKEN`
3. **Provider ID OAuth2**: ตั้งค่า `PROVIDER_ID_MODE="LIVE"`, `PROVIDER_ID_CLIENT_ID`, `PROVIDER_ID_CLIENT_SECRET`, `PROVIDER_ID_REDIRECT_URI`
4. **PostgreSQL Production**: เปลี่ยน `provider = "postgresql"` ใน `prisma/schema.prisma` และอัปเดต `DATABASE_URL`
