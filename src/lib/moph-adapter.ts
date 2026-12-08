import { prisma } from "./prisma";

export interface MophAppointmentPayload {
  hcode: string;
  booking_code: string;
  cid: string;
  patient_name: string;
  phone: string;
  clinic_code: string;
  clinic_name: string;
  service_name: string;
  appointment_date: string;
  start_time: string;
  end_time: string;
  status: string;
  note?: string;
  moph_appointment_id?: string | null;
}

export interface MophPullItem {
  moph_appointment_id: string;
  cid: string;
  patient_name: string;
  phone: string;
  health_right?: string;
  clinic_code: string;
  service_code?: string;
  appointment_date: string;
  start_time: string;
  end_time: string;
  symptoms?: string;
  status?: string;
}

/**
 * Map a local appointment record to MOPH Appointment Data Hub Open API payload.
 */
export function mapToMophPayload(
  hcode: string,
  appt: {
    bookingCode: string;
    appointmentDate: string;
    startTime: string;
    endTime: string;
    status: string;
    symptoms?: string | null;
    mophAppointmentId?: string | null;
    patient: { cid: string; fullName: string; phone: string };
    clinic: { mophClinicCode: string; name: string };
    service: { name: string };
  }
): MophAppointmentPayload {
  return {
    hcode,
    booking_code: appt.bookingCode,
    cid: appt.patient.cid,
    patient_name: appt.patient.fullName,
    phone: appt.patient.phone,
    clinic_code: appt.clinic.mophClinicCode,
    clinic_name: appt.clinic.name,
    service_name: appt.service.name,
    appointment_date: appt.appointmentDate,
    start_time: appt.startTime,
    end_time: appt.endTime,
    status: appt.status,
    note: appt.symptoms || "",
    moph_appointment_id: appt.mophAppointmentId || undefined,
  };
}

/**
 * Push a single appointment to MOPH Appointment Data Hub (or simulate in SANDBOX mode).
 */
export async function pushAppointmentToMoph(
  appointmentId: string,
  action: "CREATE" | "UPDATE" | "CANCEL" = "CREATE"
) {
  const [config, appt] = await Promise.all([
    prisma.hospitalConfig.findUnique({ where: { id: "default" } }),
    prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: { patient: true, clinic: true, service: true },
    }),
  ]);

  if (!appt) {
    throw new Error("ไม่พบรายการนัดหมายสำหรับซิงค์ MOPH");
  }

  const hcode = config?.hcode || process.env.MOPH_HOSPITAL_CODE || "10670";
  const mophMode = config?.mophMode || process.env.MOPH_MODE || "SANDBOX";
  const baseUrl = (
    config?.mophApiBaseUrl ||
    process.env.MOPH_API_BASE_URL ||
    "https://moph-appointment-cms.moph.go.th/api/v1"
  ).replace(/\/$/, "");
  const pushPath = config?.mophPushPath || "/appointments";
  const token = config?.mophApiToken || process.env.MOPH_API_TOKEN || "";

  const payload = mapToMophPayload(hcode, appt);

  // SANDBOX Mode: simulate MOPH Appointment Data Hub Open API response
  if (mophMode !== "LIVE") {
    const simulatedId =
      appt.mophAppointmentId ||
      `MOPH-SBX-${appt.appointmentDate.replace(/-/g, "")}-${Math.floor(
        1000 + Math.random() * 9000
      )}`;

    const responseObj = {
      status: "ok",
      mode: "SANDBOX",
      action,
      moph_appointment_id: simulatedId,
      synced_at: new Date().toISOString(),
    };

    await prisma.$transaction([
      prisma.appointment.update({
        where: { id: appt.id },
        data: {
          mophAppointmentId: simulatedId,
          mophSyncStatus: "SYNCED",
          mophSyncedAt: new Date(),
        },
      }),
      prisma.mophSyncLog.create({
        data: {
          direction: "PUSH",
          action,
          appointmentId: appt.id,
          status: "SUCCESS",
          httpStatus: 200,
          requestPayload: JSON.stringify(payload),
          responsePayload: JSON.stringify(responseObj),
        },
      }),
    ]);

    return { ok: true, mode: "SANDBOX", mophAppointmentId: simulatedId };
  }

  // LIVE Mode: call configured MOPH Appointment Data Hub Open API
  try {
    const method = action === "CREATE" ? "POST" : "PUT";
    const url =
      action === "CREATE" || !appt.mophAppointmentId
        ? `${baseUrl}${pushPath}`
        : `${baseUrl}${pushPath}/${encodeURIComponent(appt.mophAppointmentId)}`;

    const res = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        "X-Hospital-Code": hcode,
      },
      body: JSON.stringify({ ...payload, action }),
    });

    const text = await res.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { raw: text };
    }

    if (!res.ok) {
      await prisma.$transaction([
        prisma.appointment.update({
          where: { id: appt.id },
          data: { mophSyncStatus: "FAILED" },
        }),
        prisma.mophSyncLog.create({
          data: {
            direction: "PUSH",
            action,
            appointmentId: appt.id,
            status: "FAILED",
            httpStatus: res.status,
            requestPayload: JSON.stringify(payload),
            responsePayload: JSON.stringify(parsed),
            errorMessage: `MOPH API HTTP ${res.status}`,
          },
        }),
      ]);
      return {
        ok: false,
        mode: "LIVE",
        error: `MOPH API HTTP ${res.status}`,
      };
    }

    const remoteId =
      String(
        parsed.moph_appointment_id ||
          (parsed.data as Record<string, unknown> | undefined)
            ?.moph_appointment_id ||
          parsed.id ||
          appt.mophAppointmentId ||
          `MOPH-${appt.bookingCode}`
      );

    await prisma.$transaction([
      prisma.appointment.update({
        where: { id: appt.id },
        data: {
          mophAppointmentId: remoteId,
          mophSyncStatus: "SYNCED",
          mophSyncedAt: new Date(),
        },
      }),
      prisma.mophSyncLog.create({
        data: {
          direction: "PUSH",
          action,
          appointmentId: appt.id,
          status: "SUCCESS",
          httpStatus: res.status,
          requestPayload: JSON.stringify(payload),
          responsePayload: JSON.stringify(parsed),
        },
      }),
    ]);

    return { ok: true, mode: "LIVE", mophAppointmentId: remoteId };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Network error";
    await prisma.$transaction([
      prisma.appointment.update({
        where: { id: appt.id },
        data: { mophSyncStatus: "FAILED" },
      }),
      prisma.mophSyncLog.create({
        data: {
          direction: "PUSH",
          action,
          appointmentId: appt.id,
          status: "FAILED",
          requestPayload: JSON.stringify(payload),
          errorMessage: message,
        },
      }),
    ]);
    return { ok: false, mode: "LIVE", error: message };
  }
}

/**
 * Pull appointments booked via MOPH Appointment / หมอพร้อม into local DB.
 */
export async function pullAppointmentsFromMoph(targetDate?: string) {
  const config = await prisma.hospitalConfig.findUnique({
    where: { id: "default" },
  });
  const hcode = config?.hcode || process.env.MOPH_HOSPITAL_CODE || "10670";
  const mophMode = config?.mophMode || process.env.MOPH_MODE || "SANDBOX";
  const baseUrl = (
    config?.mophApiBaseUrl ||
    process.env.MOPH_API_BASE_URL ||
    "https://moph-appointment-cms.moph.go.th/api/v1"
  ).replace(/\/$/, "");
  const pullPath = config?.mophPullPath || "/appointments/sync";
  const token = config?.mophApiToken || process.env.MOPH_API_TOKEN || "";

  const dateStr =
    targetDate || new Date().toISOString().slice(0, 10);

  let incomingItems: MophPullItem[] = [];

  if (mophMode !== "LIVE") {
    // Generate a deterministic sandbox sample booking from หมอพร้อม for demonstration
    const sampleSlot = await prisma.appointmentSlot.findFirst({
      where: {
        date: { gte: dateStr },
        status: "OPEN",
      },
      include: { clinic: true },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    });

    if (sampleSlot) {
      const mophId = `MOPH-PULL-${sampleSlot.date.replace(/-/g, "")}-${sampleSlot.startTime.replace(":", "")}`;
      incomingItems = [
        {
          moph_appointment_id: mophId,
          cid: "1100800543219",
          patient_name: "นายธนพล หมอพร้อม (ซิงค์จาก MOPH)",
          phone: "0865554433",
          health_right: "สิทธิบัตรทอง (30 บาท)",
          clinic_code: sampleSlot.clinic.mophClinicCode,
          appointment_date: sampleSlot.date,
          start_time: sampleSlot.startTime,
          end_time: sampleSlot.endTime,
          symptoms: "นัดหมายผ่านแอปหมอพร้อม (MOPH Appointment Data Hub)",
          status: "CONFIRMED",
        },
      ];
    }
  } else {
    try {
      const url = `${baseUrl}${pullPath}?hcode=${encodeURIComponent(
        hcode
      )}&date=${encodeURIComponent(dateStr)}`;
      const res = await fetch(url, {
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          "X-Hospital-Code": hcode,
        },
      });
      if (!res.ok) {
        const errText = await res.text();
        await prisma.mophSyncLog.create({
          data: {
            direction: "PULL",
            action: "SYNC_PULL",
            status: "FAILED",
            httpStatus: res.status,
            requestPayload: JSON.stringify({ hcode, date: dateStr }),
            errorMessage: `HTTP ${res.status}: ${errText}`,
          },
        });
        return { ok: false, imported: 0, skipped: 0, error: `HTTP ${res.status}` };
      }
      const data = await res.json();
      incomingItems = Array.isArray(data)
        ? data
        : Array.isArray(data.data)
        ? data.data
        : [];
    } catch (err) {
      const message = err instanceof Error ? err.message : "Network error";
      await prisma.mophSyncLog.create({
        data: {
          direction: "PULL",
          action: "SYNC_PULL",
          status: "FAILED",
          requestPayload: JSON.stringify({ hcode, date: dateStr }),
          errorMessage: message,
        },
      });
      return { ok: false, imported: 0, skipped: 0, error: message };
    }
  }

  let imported = 0;
  let skipped = 0;

  for (const item of incomingItems) {
    const exists = await prisma.appointment.findUnique({
      where: { mophAppointmentId: item.moph_appointment_id },
    });
    if (exists) {
      skipped++;
      continue;
    }

    const clinic =
      (await prisma.clinic.findFirst({
        where: { mophClinicCode: item.clinic_code },
        include: { services: true },
      })) ||
      (await prisma.clinic.findFirst({ include: { services: true } }));

    if (!clinic || clinic.services.length === 0) {
      skipped++;
      continue;
    }

    const slot = await prisma.appointmentSlot.findFirst({
      where: {
        clinicId: clinic.id,
        date: item.appointment_date,
        startTime: item.start_time,
        status: "OPEN",
      },
    });

    if (!slot || slot.bookedCount >= slot.maxQuota) {
      skipped++;
      continue;
    }

    const patient = await prisma.patient.upsert({
      where: { cid: item.cid },
      update: {
        fullName: item.patient_name,
        phone: item.phone,
      },
      create: {
        cid: item.cid,
        fullName: item.patient_name,
        phone: item.phone,
        healthRight: item.health_right || "สิทธิบัตรทอง (30 บาท)",
      },
    });

    const bookingCode = `MOPH-${item.appointment_date.replace(/-/g, "")}-${Math.floor(
      100 + Math.random() * 900
    )}`;

    await prisma.$transaction([
      prisma.appointment.create({
        data: {
          bookingCode,
          patientId: patient.id,
          clinicId: clinic.id,
          serviceId: clinic.services[0].id,
          slotId: slot.id,
          dentistId: slot.dentistId,
          appointmentDate: slot.date,
          startTime: slot.startTime,
          endTime: slot.endTime,
          source: "MOPH_HUB",
          status: "CONFIRMED",
          symptoms: item.symptoms || "นัดหมายผ่าน MOPH Appointment Data Hub",
          mophAppointmentId: item.moph_appointment_id,
          mophSyncStatus: "SYNCED",
          mophSyncedAt: new Date(),
        },
      }),
      prisma.appointmentSlot.update({
        where: { id: slot.id },
        data: { bookedCount: { increment: 1 } },
      }),
    ]);

    imported++;
  }

  await prisma.mophSyncLog.create({
    data: {
      direction: "PULL",
      action: "SYNC_PULL",
      status: "SUCCESS",
      httpStatus: 200,
      requestPayload: JSON.stringify({ hcode, date: dateStr, mode: mophMode }),
      responsePayload: JSON.stringify({
        totalFetched: incomingItems.length,
        imported,
        skipped,
      }),
    },
  });

  return { ok: true, mode: mophMode, imported, skipped };
}

/**
 * Test connectivity to MOPH Appointment Data Hub.
 */
export async function testMophConnection() {
  const config = await prisma.hospitalConfig.findUnique({
    where: { id: "default" },
  });
  const mophMode = config?.mophMode || "SANDBOX";
  const hcode = config?.hcode || "10670";
  const baseUrl =
    config?.mophApiBaseUrl || "https://moph-appointment-cms.moph.go.th/api/v1";

  if (mophMode !== "LIVE") {
    return {
      ok: true,
      mode: "SANDBOX",
      message: `เชื่อมต่อ MOPH Appointment Data Hub (Sandbox Mode) สำเร็จ — รหัสสถานพยาบาล ${hcode}`,
    };
  }

  try {
    const res = await fetch(baseUrl, {
      method: "GET",
      headers: config?.mophApiToken
        ? { Authorization: `Bearer ${config.mophApiToken}` }
        : {},
    });
    return {
      ok: res.ok || res.status === 401 || res.status === 404,
      mode: "LIVE",
      httpStatus: res.status,
      message: res.ok
        ? `เชื่อมต่อ ${baseUrl} สำเร็จ (HTTP ${res.status})`
        : `เข้าถึงปลายทางได้แต่ได้รับ HTTP ${res.status} — กรุณาตรวจสอบ Token/Endpoint`,
    };
  } catch (err) {
    return {
      ok: false,
      mode: "LIVE",
      message:
        err instanceof Error
          ? `ไม่สามารถเชื่อมต่อ ${baseUrl}: ${err.message}`
          : "Connection failed",
    };
  }
}
