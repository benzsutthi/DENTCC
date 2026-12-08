import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStaffSession } from "@/lib/auth";
import { sendLineAppointmentNotification } from "@/lib/line";

/**
 * Triggers 1-day-ahead LINE Flex Message reminders for upcoming appointments.
 * Can be called by an external cron job (with x-cron-secret header) or by a logged-in staff user.
 */
export async function POST(request: Request) {
  const cronSecret = request.headers.get("x-cron-secret");
  const expectedSecret = process.env.CRON_SECRET || "dentcc-cron-secret";
  const staffSession = await getStaffSession();

  if (!staffSession && cronSecret !== expectedSecret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = `${tomorrow.getFullYear()}-${String(
    tomorrow.getMonth() + 1
  ).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;

  const [hospital, appointments] = await Promise.all([
    prisma.hospitalConfig.findUnique({ where: { id: "default" } }),
    prisma.appointment.findMany({
      where: {
        appointmentDate: tomorrowStr,
        status: { in: ["CONFIRMED", "RESCHEDULED"] },
        reminderSentAt: null,
      },
      include: {
        patient: true,
        clinic: true,
        service: true,
        dentist: { select: { fullName: true } },
      },
    }),
  ]);

  let sentCount = 0;
  for (const appt of appointments) {
    await sendLineAppointmentNotification({
      type: "REMINDER",
      lineUserId: appt.patient.lineUserId,
      input: {
        appointmentId: appt.id,
        bookingCode: appt.bookingCode,
        patientName: appt.patient.fullName,
        clinicName: appt.clinic.name,
        serviceName: appt.service.name,
        dentistName: appt.dentist?.fullName,
        appointmentDate: appt.appointmentDate,
        startTime: appt.startTime,
        endTime: appt.endTime,
        hospitalName: hospital?.hospitalName || "กลุ่มงานทันตกรรม (DENTCC)",
      },
    });

    await prisma.appointment.update({
      where: { id: appt.id },
      data: { reminderSentAt: new Date() },
    });
    sentCount++;
  }

  return NextResponse.json({
    ok: true,
    targetDate: tomorrowStr,
    sentCount,
  });
}
