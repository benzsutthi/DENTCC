import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

function formatDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

async function main() {
  console.log("Seeding DENTCC database...");

  // 1. Hospital Config
  await prisma.hospitalConfig.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      hcode: process.env.MOPH_HOSPITAL_CODE || "10670",
      hospitalName: "กลุ่มงานทันตกรรม โรงพยาบาลตัวอย่าง (DENTCC)",
      phone: "02-590-1234",
      address: "อาคารผู้ป่วยนอก ชั้น 2 คลินิกทันตกรรม",
      mophMode: process.env.MOPH_MODE || "SANDBOX",
      mophApiBaseUrl:
        process.env.MOPH_API_BASE_URL ||
        "https://moph-appointment-cms.moph.go.th/api/v1",
      mophApiToken: process.env.MOPH_API_TOKEN || "",
      lineMode: process.env.LINE_MODE || "SANDBOX",
    },
  });

  // 2. Staff Users (Admin, Dentists, Staff)
  const adminHash = await bcrypt.hash("admin1234", 10);
  const dentistHash = await bcrypt.hash("dentist1234", 10);
  const staffHash = await bcrypt.hash("staff1234", 10);

  await prisma.staffUser.upsert({
    where: { username: "admin" },
    update: {},
    create: {
      username: "admin",
      passwordHash: adminHash,
      fullName: "นพ.ผู้ดูแล ระบบนัดหมาย",
      role: "ADMIN",
      providerId: "PROV-ADMIN-10670",
      licenseNo: "ADM-0001",
    },
  });

  const dentist1 = await prisma.staffUser.upsert({
    where: { username: "dr.somchai" },
    update: {},
    create: {
      username: "dr.somchai",
      passwordHash: dentistHash,
      fullName: "ทพ.สมชาย ใจดี",
      role: "DENTIST",
      providerId: "PROV-DENT-001",
      licenseNo: "ท.12345",
    },
  });

  const dentist2 = await prisma.staffUser.upsert({
    where: { username: "dr.naree" },
    update: {},
    create: {
      username: "dr.naree",
      passwordHash: dentistHash,
      fullName: "ทพญ.นารี รักษาฟัน",
      role: "DENTIST",
      providerId: "PROV-DENT-002",
      licenseNo: "ท.23456",
    },
  });

  await prisma.staffUser.upsert({
    where: { username: "staff01" },
    update: {},
    create: {
      username: "staff01",
      passwordHash: staffHash,
      fullName: "นางสาวสุนิสา จุดนัดหมาย",
      role: "STAFF",
      providerId: "PROV-STAFF-001",
    },
  });

  // 3. Clinics (Multi-clinic ready; starts with Dental General & Dental Surgery)
  const dentalGeneral = await prisma.clinic.upsert({
    where: { code: "DENT-GEN" },
    update: {},
    create: {
      code: "DENT-GEN",
      mophClinicCode: "01100",
      name: "คลินิกทันตกรรมทั่วไป",
      description: "ตรวจสุขภาพช่องปาก ขูดหินปูน อุดฟัน ถอนฟันทั่วไป",
      isActive: true,
    },
  });

  const dentalSpecialty = await prisma.clinic.upsert({
    where: { code: "DENT-SPEC" },
    update: {},
    create: {
      code: "DENT-SPEC",
      mophClinicCode: "01101",
      name: "คลินิกศัลยกรรมช่องปากและรักษารากฟัน",
      description: "ผ่าฟันคุด รักษารากฟัน และทันตกรรมเฉพาะทาง",
      isActive: true,
    },
  });

  // 4. Dental Services / Procedures
  const servicesData = [
    {
      clinicId: dentalGeneral.id,
      code: "SRV-CHECKUP",
      name: "ตรวจสุขภาพช่องปากและวางแผนการรักษา",
      durationMinutes: 20,
      description: "ตรวจเช็กฟันผุ เหงือกอักเสบ และให้คำปรึกษา",
    },
    {
      clinicId: dentalGeneral.id,
      code: "SRV-SCALING",
      name: "ขูดหินปูนและขัดฟัน",
      durationMinutes: 30,
      description: "ขูดหินปูนทำความสะอาดคราบหินปูนและคราบจุลินทรีย์",
    },
    {
      clinicId: dentalGeneral.id,
      code: "SRV-FILLING",
      name: "อุดฟัน",
      durationMinutes: 40,
      description: "อุดฟันผุด้วยวัสดุสีเหมือนฟันหรืออมัลกัม",
    },
    {
      clinicId: dentalGeneral.id,
      code: "SRV-EXTRACT",
      name: "ถอนฟันทั่วไป",
      durationMinutes: 30,
      description: "ถอนฟันน้ำนมหรือฟันแท้ที่ไม่ซับซ้อน",
    },
    {
      clinicId: dentalSpecialty.id,
      code: "SRV-WISDOM",
      name: "ผ่าฟันคุด",
      durationMinutes: 60,
      description: "ศัลยกรรมผ่าฟันคุดโดยทันตแพทย์เฉพาะทาง",
    },
    {
      clinicId: dentalSpecialty.id,
      code: "SRV-ROOTCANAL",
      name: "รักษารากฟัน",
      durationMinutes: 60,
      description: "รักษาคลองรากฟันและบูรณะตัวฟัน",
    },
  ];

  const services: Record<string, string> = {};
  for (const s of servicesData) {
    const rec = await prisma.dentalService.upsert({
      where: { code: s.code },
      update: {},
      create: s,
    });
    services[s.code] = rec.id;
  }

  // 5. Generate Slots for next 14 days (skip Sundays)
  const timeBlocks = [
    { startTime: "08:30", endTime: "09:30", maxQuota: 4 },
    { startTime: "09:30", endTime: "10:30", maxQuota: 4 },
    { startTime: "10:30", endTime: "11:30", maxQuota: 4 },
    { startTime: "13:00", endTime: "14:00", maxQuota: 4 },
    { startTime: "14:00", endTime: "15:00", maxQuota: 4 },
    { startTime: "15:00", endTime: "16:00", maxQuota: 3 },
  ];

  const today = new Date();
  let todaySlot1Id = "";
  let todaySlot2Id = "";
  let tomorrowSlot1Id = "";
  let todayStr = formatDate(today);
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  let tomorrowStr = formatDate(tomorrow);

  for (let offset = 0; offset < 14; offset++) {
    const d = new Date(today);
    d.setDate(today.getDate() + offset);
    if (d.getDay() === 0 && offset > 1) continue; // skip Sundays (except today/tomorrow for easy testing)
    const dateStr = formatDate(d);

    for (const block of timeBlocks) {
      const slotGen = await prisma.appointmentSlot.upsert({
        where: {
          clinicId_date_startTime_dentistId: {
            clinicId: dentalGeneral.id,
            date: dateStr,
            startTime: block.startTime,
            dentistId: dentist1.id,
          },
        },
        update: {},
        create: {
          clinicId: dentalGeneral.id,
          dentistId: dentist1.id,
          date: dateStr,
          startTime: block.startTime,
          endTime: block.endTime,
          maxQuota: block.maxQuota,
          bookedCount: 0,
          status: "OPEN",
        },
      });

      if (offset === 0 && block.startTime === "09:30") todaySlot1Id = slotGen.id;
      if (offset === 0 && block.startTime === "13:00") todaySlot2Id = slotGen.id;
      if (offset === 1 && block.startTime === "09:30") tomorrowSlot1Id = slotGen.id;

      // Specialty clinic morning & afternoon slots
      if (block.startTime === "09:30" || block.startTime === "13:00") {
        await prisma.appointmentSlot.upsert({
          where: {
            clinicId_date_startTime_dentistId: {
              clinicId: dentalSpecialty.id,
              date: dateStr,
              startTime: block.startTime,
              dentistId: dentist2.id,
            },
          },
          update: {},
          create: {
            clinicId: dentalSpecialty.id,
            dentistId: dentist2.id,
            date: dateStr,
            startTime: block.startTime,
            endTime: block.endTime,
            maxQuota: 2,
            bookedCount: 0,
            status: "OPEN",
          },
        });
      }
    }
  }

  // 6. Sample Patients & Appointments (LINE_LIFF + MOPH_HUB)
  const p1 = await prisma.patient.upsert({
    where: { cid: "1100702483912" },
    update: {},
    create: {
      cid: "1100702483912",
      lineUserId: "U_DEMO_PATIENT_001",
      lineDisplayName: "สมหญิง ใจงาม (Demo)",
      fullName: "นางสาวสมหญิง ใจงาม",
      phone: "0812345678",
      healthRight: "สิทธิบัตรทอง (30 บาท)",
    },
  });

  const p2 = await prisma.patient.upsert({
    where: { cid: "3100900123455" },
    update: {},
    create: {
      cid: "3100900123455",
      lineUserId: "U_MOPH_PATIENT_002",
      lineDisplayName: "วิชัย หมอพร้อม",
      fullName: "นายวิชัย มั่นคง",
      phone: "0898765432",
      healthRight: "สิทธิประกันสังคม",
    },
  });

  const existingCount = await prisma.appointment.count();
  if (existingCount === 0 && todaySlot1Id && todaySlot2Id && tomorrowSlot1Id) {
    const appt1 = await prisma.appointment.create({
      data: {
        bookingCode: `DENT-${todayStr.replace(/-/g, "")}-001`,
        patientId: p1.id,
        clinicId: dentalGeneral.id,
        serviceId: services["SRV-SCALING"],
        slotId: todaySlot1Id,
        dentistId: dentist1.id,
        appointmentDate: todayStr,
        startTime: "09:30",
        endTime: "10:30",
        source: "LINE_LIFF",
        status: "CONFIRMED",
        symptoms: "ขูดหินปูนประจำปี มีเลือดออกตามไรฟันเล็กน้อย",
        mophAppointmentId: `MOPH-SBX-${todayStr.replace(/-/g, "")}-001`,
        mophSyncStatus: "SYNCED",
        mophSyncedAt: new Date(),
      },
    });

    await prisma.appointmentSlot.update({
      where: { id: todaySlot1Id },
      data: { bookedCount: { increment: 1 } },
    });

    const appt2 = await prisma.appointment.create({
      data: {
        bookingCode: `DENT-${todayStr.replace(/-/g, "")}-002`,
        patientId: p2.id,
        clinicId: dentalGeneral.id,
        serviceId: services["SRV-FILLING"],
        slotId: todaySlot2Id,
        dentistId: dentist1.id,
        appointmentDate: todayStr,
        startTime: "13:00",
        endTime: "14:00",
        source: "MOPH_HUB",
        status: "CONFIRMED",
        symptoms: "จองผ่านหมอพร้อม — เสียวฟันกรามล่างขวา",
        mophAppointmentId: `MOPH-HUB-${todayStr.replace(/-/g, "")}-889`,
        mophSyncStatus: "SYNCED",
        mophSyncedAt: new Date(),
      },
    });

    await prisma.appointmentSlot.update({
      where: { id: todaySlot2Id },
      data: { bookedCount: { increment: 1 } },
    });

    const appt3 = await prisma.appointment.create({
      data: {
        bookingCode: `DENT-${tomorrowStr.replace(/-/g, "")}-001`,
        patientId: p1.id,
        clinicId: dentalGeneral.id,
        serviceId: services["SRV-CHECKUP"],
        slotId: tomorrowSlot1Id,
        dentistId: dentist1.id,
        appointmentDate: tomorrowStr,
        startTime: "09:30",
        endTime: "10:30",
        source: "LINE_LIFF",
        status: "CONFIRMED",
        symptoms: "ตรวจติดตามอาการ",
        mophAppointmentId: `MOPH-SBX-${tomorrowStr.replace(/-/g, "")}-002`,
        mophSyncStatus: "SYNCED",
        mophSyncedAt: new Date(),
      },
    });

    await prisma.appointmentSlot.update({
      where: { id: tomorrowSlot1Id },
      data: { bookedCount: { increment: 1 } },
    });

    await prisma.mophSyncLog.createMany({
      data: [
        {
          direction: "PUSH",
          action: "CREATE",
          appointmentId: appt1.id,
          status: "SUCCESS",
          httpStatus: 200,
          requestPayload: JSON.stringify({
            hcode: "10670",
            booking_code: appt1.bookingCode,
            clinic_code: "01100",
            date: todayStr,
            time: "09:30",
          }),
          responsePayload: JSON.stringify({
            status: "ok",
            moph_appointment_id: appt1.mophAppointmentId,
            mode: "SANDBOX",
          }),
        },
        {
          direction: "PULL",
          action: "SYNC_PULL",
          appointmentId: appt2.id,
          status: "SUCCESS",
          httpStatus: 200,
          requestPayload: JSON.stringify({ hcode: "10670", date: todayStr }),
          responsePayload: JSON.stringify({
            imported: 1,
            moph_appointment_id: appt2.mophAppointmentId,
            mode: "SANDBOX",
          }),
        },
      ],
    });

    await prisma.notificationLog.create({
      data: {
        appointmentId: appt1.id,
        lineUserId: p1.lineUserId!,
        type: "CONFIRM",
        status: "SANDBOX",
        title: `ยืนยันนัดหมาย ${appt1.bookingCode}`,
        messagePayload: JSON.stringify({
          type: "flex",
          altText: `ยืนยันนัดหมายทันตกรรม ${appt1.bookingCode}`,
          bookingCode: appt1.bookingCode,
          date: todayStr,
          time: "09:30 - 10:30",
        }),
      },
    });

    void appt3;
  }

  console.log("DENTCC seed complete!");
}

main()
  .catch((e) => {
    console.error("Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
