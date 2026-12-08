import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const clinicId = searchParams.get("clinicId");
  const date = searchParams.get("date");
  const dateFrom = searchParams.get("dateFrom");
  const dateTo = searchParams.get("dateTo");

  const where: Record<string, unknown> = {
    status: "OPEN",
  };
  if (clinicId) where.clinicId = clinicId;
  if (date) {
    where.date = date;
  } else if (dateFrom || dateTo) {
    where.date = {
      ...(dateFrom ? { gte: dateFrom } : {}),
      ...(dateTo ? { lte: dateTo } : {}),
    };
  } else {
    where.date = { gte: new Date().toISOString().slice(0, 10) };
  }

  const slots = await prisma.appointmentSlot.findMany({
    where,
    include: {
      clinic: { select: { id: true, name: true, code: true } },
      dentist: { select: { id: true, fullName: true, licenseNo: true } },
    },
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
  });

  const formatted = slots.map((s) => ({
    ...s,
    availableQuota: Math.max(0, s.maxQuota - s.bookedCount),
  }));

  return NextResponse.json({ slots: formatted });
}
