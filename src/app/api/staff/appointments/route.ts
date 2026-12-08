import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffAuth } from "@/lib/auth";

export async function GET(request: Request) {
  const { errorResponse } = await requireStaffAuth();
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(request.url);
  const date = searchParams.get("date");
  const clinicId = searchParams.get("clinicId");
  const status = searchParams.get("status");
  const source = searchParams.get("source");
  const search = searchParams.get("search")?.trim();

  const where: Record<string, unknown> = {};
  if (date) where.appointmentDate = date;
  if (clinicId) where.clinicId = clinicId;
  if (status) where.status = status;
  if (source) where.source = source;
  if (search) {
    where.OR = [
      { bookingCode: { contains: search } },
      { patient: { fullName: { contains: search } } },
      { patient: { cid: { contains: search } } },
      { patient: { phone: { contains: search } } },
    ];
  }

  const appointments = await prisma.appointment.findMany({
    where,
    include: {
      patient: true,
      clinic: true,
      service: true,
      dentist: { select: { id: true, fullName: true } },
    },
    orderBy: [{ appointmentDate: "desc" }, { startTime: "asc" }],
    take: 200,
  });

  return NextResponse.json({ appointments });
}
