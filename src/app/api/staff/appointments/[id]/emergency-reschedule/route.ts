import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffAuth } from "@/lib/auth";
import { sendLineAppointmentNotification } from "@/lib/line";
import { pushAppointmentToMoph } from "@/lib/moph-adapter";

/**
 * Staff emergency reschedule: moves an appointment to a new slot (or marks RESCHEDULED)
 * and immediately dispatches a LINE Flex Message notification to the patient.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireStaffAuth();
  if (errorResponse) return errorResponse;

  try {
    const { id } = await context.params;
    const body = await request.json();
    const newSlotId = body.newSlotId ? String(body.newSlotId) : undefined;
    const reason =
      String(body.reason || "").trim() ||
      "ขออภัย มีเหตุฉุกเฉินในแผนกทันตกรรม โรงพยาบาลขออนุญาตเลื่อนนัดหมายของท่าน";

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.appointment.findUnique({ where: { id } });
      if (!existing) throw new Error("NOT_FOUND");

      let nextSlotId = existing.slotId;
      let nextDate = existing.appointmentDate;
      let nextStart = existing.startTime;
      let nextEnd = existing.endTime;
      let nextDentistId = existing.dentistId;

      if (newSlotId && newSlotId !== existing.slotId) {
        const newSlot = await tx.appointmentSlot.findUnique({
          where: { id: newSlotId },
        });
        if (!newSlot || newSlot.status !== "OPEN") {
          throw new Error("SLOT_UNAVAILABLE");
        }
        if (newSlot.bookedCount >= newSlot.maxQuota) {
          throw new Error("SLOT_FULL");
        }

        if (existing.status !== "CANCELLED") {
          await tx.appointmentSlot.update({
            where: { id: existing.slotId },
            data: { bookedCount: { decrement: 1 } },
          });
        }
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

      return tx.appointment.update({
        where: { id },
        data: {
          slotId: nextSlotId,
          appointmentDate: nextDate,
          startTime: nextStart,
          endTime: nextEnd,
          dentistId: nextDentistId,
          status: "RESCHEDULED",
          rescheduleReason: reason,
        },
        include: {
          patient: true,
          clinic: true,
          service: true,
          dentist: { select: { id: true, fullName: true } },
        },
      });
    });

    const hospital = await prisma.hospitalConfig.findUnique({
      where: { id: "default" },
    });

    const [lineRes, mophRes] = await Promise.allSettled([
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
          rescheduleReason: reason,
        },
      }),
      pushAppointmentToMoph(updated.id, "UPDATE"),
    ]);

    return NextResponse.json({
      appointment: updated,
      lineNotification:
        lineRes.status === "fulfilled"
          ? { status: lineRes.value.status }
          : { status: "FAILED" },
      mophSync:
        mophRes.status === "fulfilled"
          ? mophRes.value
          : { ok: false },
    });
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
    console.error("Emergency reschedule error:", err);
    return NextResponse.json(
      { error: "ไม่สามารถเลื่อนนัดฉุกเฉินได้" },
      { status: 500 }
    );
  }
}
