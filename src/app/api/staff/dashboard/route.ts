import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffAuth } from "@/lib/auth";

export async function GET() {
  const { errorResponse } = await requireStaffAuth();
  if (errorResponse) return errorResponse;

  const today = new Date().toISOString().slice(0, 10);

  const [
    todayAppointments,
    todaySlots,
    totalPendingMoph,
    totalFailedMoph,
    hospitalConfig,
    recentLogs,
  ] = await Promise.all([
    prisma.appointment.findMany({
      where: { appointmentDate: today },
      include: {
        patient: true,
        clinic: true,
        service: true,
        dentist: { select: { id: true, fullName: true } },
      },
      orderBy: [{ startTime: "asc" }, { createdAt: "asc" }],
    }),
    prisma.appointmentSlot.findMany({
      where: { date: today, status: "OPEN" },
    }),
    prisma.appointment.count({ where: { mophSyncStatus: "PENDING" } }),
    prisma.appointment.count({ where: { mophSyncStatus: "FAILED" } }),
    prisma.hospitalConfig.findUnique({ where: { id: "default" } }),
    prisma.mophSyncLog.findMany({
      take: 5,
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const activeToday = todayAppointments.filter((a) => a.status !== "CANCELLED");
  const checkedInToday = todayAppointments.filter(
    (a) => a.status === "CHECKED_IN" || a.status === "COMPLETED"
  ).length;
  const lineCount = activeToday.filter((a) => a.source === "LINE_LIFF").length;
  const mophCount = activeToday.filter((a) => a.source === "MOPH_HUB").length;
  const staffCount = activeToday.filter(
    (a) => a.source === "STAFF_PORTAL"
  ).length;

  const totalQuotaToday = todaySlots.reduce((acc, s) => acc + s.maxQuota, 0);
  const totalBookedToday = todaySlots.reduce((acc, s) => acc + s.bookedCount, 0);

  return NextResponse.json({
    today,
    hospital: hospitalConfig,
    metrics: {
      totalToday: activeToday.length,
      checkedInToday,
      totalQuotaToday,
      totalBookedToday,
      lineCount,
      mophCount,
      staffCount,
      totalPendingMoph,
      totalFailedMoph,
    },
    todayAppointments,
    recentLogs,
  });
}
