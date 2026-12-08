import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { updateAppointmentSchema } from "@/lib/validators";
import { sendLineAppointmentNotification } from "@/lib/line";
import { pushAppointmentToMoph } from "@/lib/moph-adapter";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const [appointment, hospital] = await Promise.all([
    prisma.appointment.findUnique({
      where: { id },
      include: {
        patient: true,
        clinic: true,
        service: true,
        dentist: { select: { id: true, fullName: true, licenseNo: true } },
      },
    }),
    prisma.hospitalConfig.findUnique({
      where: { id: "default" },
      select: { hcode: true, hospitalName: true, phone: true, address: true },
    }),
  ]);

  if (!appointment) {
    return NextResponse.json({ error: "ไม่พบรายการนัดหมาย" }, { status: 404 });
  }

  return NextResponse.json({ appointment, hospital });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const raw = await request.json();
    const parsed = updateAppointmentSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "ข้อมูลไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const data = parsed.data;

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.appointment.findUnique({
        where: { id },
        include: { slot: true },
      });
      if (!existing) throw new Error("NOT_FOUND");

      let nextSlotId = existing.slotId;
      let nextDate = existing.appointmentDate;
      let nextStart = existing.startTime;
      let nextEnd = existing.endTime;
      let nextDentistId = existing.dentistId;

      // Case 1: Rescheduling to a new slot
      if (data.newSlotId && data.newSlotId !== existing.slotId) {
        const newSlot = await tx.appointmentSlot.findUnique({
          where: { id: data.newSlotId },
        });
        if (!newSlot || newSlot.status !== "OPEN") {
          throw new Error("SLOT_UNAVAILABLE");
        }
        if (newSlot.bookedCount >= newSlot.maxQuota) {
          throw new Error("SLOT_FULL");
        }

        // Release old slot quota if appointment was previously active
        if (existing.status !== "CANCELLED") {
          await tx.appointmentSlot.update({
            where: { id: existing.slotId },
            data: { bookedCount: { decrement: 1 } },
          });
        }
        // Reserve new slot quota
        await tx.appointmentSlot.update({
          where: { id: newSlot.id },
          data: { bookedCount: { increment: 1 } },
        });

        nextSlotId = newSlot.id;
        nextDate = newSlot.date;
        nextStart = newSlot.startTime;
        nextEnd = newSlot.endTime;
        nextDentistId = newSlot.dentistId;
      }

      // Case 2: Cancelling an active appointment releases quota
      if (data.status === "CANCELLED" && existing.status !== "CANCELLED") {
        await tx.appointmentSlot.update({
          where: { id: existing.slotId },
          data: {
            bookedCount: {
              decrement: existing.slot.bookedCount > 0 ? 1 : 0,
            },
          },
        });
      }

      return tx.appointment.update({
        where: { id },
        data: {
          slotId: nextSlotId,
          appointmentDate: nextDate,
          startTime: nextStart,
          endTime: nextEnd,
          dentistId: nextDentistId,
          status: data.status ?? (data.newSlotId ? "RESCHEDULED" : existing.status),
          rescheduleReason: data.rescheduleReason ?? existing.rescheduleReason,
          symptoms: data.symptoms ?? existing.symptoms,
        },
        include: {
          patient: true,
          clinic: true,
          service: true,
          dentist: { select: { id: true, fullName: true, licenseNo: true } },
        },
      });
    });

    const hospital = await prisma.hospitalConfig.findUnique({
      where: { id: "default" },
    });

    // Notify LINE & Sync MOPH on cancel or reschedule
    if (updated.status === "CANCELLED") {
      await Promise.allSettled([
        sendLineAppointmentNotification({
          type: "CANCEL",
          lineUserId: updated.patient.lineUserId,
          input: {
            appointmentId: updated.id,
            bookingCode: updated.bookingCode,
            patientName: updated.patient.fullName,
            clinicName: updated.clinic.name,
            serviceName: updated.service.name,
            dentistName: updated.dentist?.fullName,
            appointmentDate: updated.appointmentDate,
            startTime: updated.startTime,
            endTime: updated.endTime,
            hospitalName: hospital?.hospitalName || "กลุ่มงานทันตกรรม (DENTCC)",
            rescheduleReason: updated.rescheduleReason,
          },
        }),
        pushAppointmentToMoph(updated.id, "CANCEL"),
      ]);
    } else if (data.newSlotId || updated.status === "RESCHEDULED") {
      await Promise.allSettled([
        sendLineAppointmentNotification({
          type: "RESCHEDULE",
          lineUserId: updated.patient.lineUserId,
          input: {
            appointmentId: updated.id,
            bookingCode: updated.bookingCode,
            patientName: updated.patient.fullName,
            clinicName: updated.clinic.name,
            serviceName: updated.service.name,
            dentistName: updated.dentist?.fullName,
            appointmentDate: updated.appointmentDate,
            startTime: updated.startTime,
            endTime: updated.endTime,
            hospitalName: hospital?.hospitalName || "กลุ่มงานทันตกรรม (DENTCC)",
            rescheduleReason: updated.rescheduleReason,
          },
        }),
        pushAppointmentToMoph(updated.id, "UPDATE"),
      ]);
    } else if (data.status) {
      await Promise.allSettled([pushAppointmentToMoph(updated.id, "UPDATE")]);
    }

    return NextResponse.json({ appointment: updated });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === "NOT_FOUND") {
        return NextResponse.json({ error: "ไม่พบรายการนัดหมาย" }, { status: 404 });
      }
      if (err.message === "SLOT_FULL" || err.message === "SLOT_UNAVAILABLE") {
        return NextResponse.json(
          { error: "ช่วงเวลาใหม่ไม่ว่างหรือปิดให้บริการแล้ว" },
          { status: 409 }
        );
      }
    }
    console.error("Update appointment error:", err);
    return NextResponse.json(
      { error: "ไม่สามารถอัปเดตรายการนัดหมายได้" },
      { status: 500 }
    );
  }
}
