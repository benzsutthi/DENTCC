import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const [hospital, clinics] = await Promise.all([
    prisma.hospitalConfig.findUnique({
      where: { id: "default" },
      select: {
        hcode: true,
        hospitalName: true,
        phone: true,
        address: true,
        mophMode: true,
        lineMode: true,
      },
    }),
    prisma.clinic.findMany({
      where: { isActive: true },
      include: {
        services: {
          where: { isActive: true },
          orderBy: { code: "asc" },
        },
      },
      orderBy: { code: "asc" },
    }),
  ]);

  return NextResponse.json({ hospital, clinics });
}
