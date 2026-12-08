import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lineUserId = searchParams.get("lineUserId")?.trim();
  const cid = searchParams.get("cid")?.replace(/\D/g, "");

  if (!lineUserId && !cid) {
    return NextResponse.json(
      { error: "กรุณาระบุ lineUserId หรือเลขบัตรประชาชน 13 หลัก" },
      { status: 400 }
    );
  }

  const patient = await prisma.patient.findFirst({
    where: {
      OR: [
        ...(lineUserId ? [{ lineUserId }] : []),
        ...(cid ? [{ cid }] : []),
      ],
    },
  });

  if (!patient) {
    return NextResponse.json({ patient: null, appointments: [] });
  }

  const appointments = await prisma.appointment.findMany({
    where: { patientId: patient.id },
    include: {
      clinic: true,
      service: true,
      dentist: { select: { id: true, fullName: true, licenseNo: true } },
    },
    orderBy: [{ appointmentDate: "desc" }, { startTime: "desc" }],
  });

  return NextResponse.json({ patient, appointments });
}
