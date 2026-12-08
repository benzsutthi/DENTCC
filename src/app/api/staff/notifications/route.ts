import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffAuth } from "@/lib/auth";

export async function GET() {
  const { errorResponse } = await requireStaffAuth();
  if (errorResponse) return errorResponse;

  const logs = await prisma.notificationLog.findMany({
    include: {
      appointment: {
        select: {
          id: true,
          bookingCode: true,
          appointmentDate: true,
          startTime: true,
          patient: { select: { fullName: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return NextResponse.json({ logs });
}
