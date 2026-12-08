import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createAppointmentSchema } from "@/lib/validators";
import { sendLineAppointmentNotification } from "@/lib/line";
import { pushAppointmentToMoph } from "@/lib/moph-adapter";

export async function POST(request: Request) {
  try {
    const raw = await request.json();
    const parsed = createAppointmentSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message || "ข้อมูลไม่ถูกต้อง",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const data = parsed.data;

    // Atomic transaction: verify slot quota, upsert patient, create appointment, increment bookedCount
    const created = await prisma.$transaction(async (tx) => {
      const slot = await tx.appointmentSlot.findUnique({
        where: { id: data.slotId },
        include: { clinic: true, dentist: true },
      });

      if (!slot || slot.status !== "OPEN") {
        throw new Error("SLOT_UNAVAILABLE");
      }
      if (slot.bookedCount >= slot.maxQuota) {
        throw new Error("SLOT_FULL");
      }

      const service = await tx.dentalService.findUnique({
        where: { id: data.serviceId },
      });
      if (!service) {
        throw new Error("SERVICE_NOT_FOUND");
      }

      // Upsert patient by CID; attach lineUserId if provided and not owned by another CID
      const existingByLine = data.lineUserId
        ? await tx.patient.findUnique({
            where: { lineUserId: data.lineUserId },
          })
        : null;

      const safeLineUserId =
        data.lineUserId &&
        (!existingByLine || existingByLine.cid === data.cid)
          ? data.lineUserId
          : undefined;

      const patient = await tx.patient.upsert({
        where: { cid: data.cid },
        update: {
          fullName: data.fullName,
          phone: data.phone,
          healthRight: data.healthRight,
          ...(safeLineUserId ? { lineUserId: safeLineUserId } : {}),
          ...(data.lineDisplayName
            ? { lineDisplayName: data.lineDisplayName }
            : {}),
        },
        create: {
          cid: data.cid,
          fullName: data.fullName,
          phone: data.phone,
          healthRight: data.healthRight,
          lineUserId: safeLineUserId,
          lineDisplayName: data.lineDisplayName,
        },
      });

      // Prevent duplicate active booking for same patient on same slot
      const dup = await tx.appointment.findFirst({
        where: {
          patientId: patient.id,
          slotId: slot.id,
          status: { in: ["CONFIRMED", "CHECKED_IN"] },
        },
      });
      if (dup) {
        throw new Error("DUPLICATE_BOOKING");
      }

      const dateCompact = slot.date.replace(/-/g, "");
      const countToday = await tx.appointment.count({
        where: { appointmentDate: slot.date },
      });
      const seq = String(countToday + 1).padStart(3, "0");
      const rand = Math.floor(10 + Math.random() * 90);
      const bookingCode = `DENT-${dateCompact}-${seq}${rand}`;

      const appointment = await tx.appointment.create({
        data: {
          bookingCode,
          patientId: patient.id,
          clinicId: slot.clinicId,
          serviceId: service.id,
          slotId: slot.id,
          dentistId: slot.dentistId,
          appointmentDate: slot.date,
          startTime: slot.startTime,
          endTime: slot.endTime,
          source: data.source,
          status: "CONFIRMED",
          symptoms: data.symptoms || null,
          mophSyncStatus: "PENDING",
        },
        include: {
          patient: true,
          clinic: true,
          service: true,
          dentist: { select: { id: true, fullName: true, licenseNo: true } },
        },
      });

      await tx.appointmentSlot.update({
        where: { id: slot.id },
        data: { bookedCount: { increment: 1 } },
      });

      return appointment;
    });

    // Post-commit side effects: LINE Flex Message + MOPH Push Sync
    const hospital = await prisma.hospitalConfig.findUnique({
      where: { id: "default" },
    });

    const [lineResult, mophResult] = await Promise.allSettled([
      sendLineAppointmentNotification({
        type: "CONFIRM",
        lineUserId: created.patient.lineUserId || data.lineUserId,
        input: {
          appointmentId: created.id,
          bookingCode: created.bookingCode,
          patientName: created.patient.fullName,
          clinicName: created.clinic.name,
          serviceName: created.service.name,
          dentistName: created.dentist?.fullName,
          appointmentDate: created.appointmentDate,
          startTime: created.startTime,
          endTime: created.endTime,
          hospitalName:
            hospital?.hospitalName || "กลุ่มงานทันตกรรม (DENTCC)",
        },
      }),
      pushAppointmentToMoph(created.id, "CREATE"),
    ]);

    const refreshed = await prisma.appointment.findUnique({
      where: { id: created.id },
      include: {
        patient: true,
        clinic: true,
        service: true,
        dentist: { select: { id: true, fullName: true, licenseNo: true } },
      },
    });

    return NextResponse.json(
      {
        appointment: refreshed || created,
        mophSync:
          mophResult.status === "fulfilled"
            ? mophResult.value
            : { ok: false, error: "Sync failed" },
        lineNotification:
          lineResult.status === "fulfilled"
            ? { status: lineResult.value.status }
            : { status: "FAILED" },
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === "SLOT_UNAVAILABLE") {
        return NextResponse.json(
          { error: "ช่วงเวลานัดหมายนี้ปิดให้บริการแล้ว กรุณาเลือกเวลาอื่น" },
          { status: 409 }
        );
      }
      if (err.message === "SLOT_FULL") {
        return NextResponse.json(
          { error: "คิวในช่วงเวลานี้เต็มแล้ว กรุณาเลือกช่วงเวลาอื่น" },
          { status: 409 }
        );
      }
      if (err.message === "DUPLICATE_BOOKING") {
        return NextResponse.json(
          { error: "คุณมีรายการนัดหมายในช่วงเวลานี้อยู่แล้ว" },
          { status: 409 }
        );
      }
      if (err.message === "SERVICE_NOT_FOUND") {
        return NextResponse.json(
          { error: "ไม่พบรายการบริการที่เลือก" },
          { status: 404 }
        );
      }
    }
    console.error("Create appointment error:", err);
    return NextResponse.json(
      { error: "ไม่สามารถสร้างรายการนัดหมายได้" },
      { status: 500 }
    );
  }
}
