import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffAuth } from "@/lib/auth";
import {
  pushAppointmentToMoph,
  pullAppointmentsFromMoph,
  testMophConnection,
} from "@/lib/moph-adapter";

export async function POST(request: Request) {
  const { errorResponse } = await requireStaffAuth();
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const action = String(body.action || "");

    if (action === "TEST") {
      const result = await testMophConnection();
      return NextResponse.json(result);
    }

    if (action === "PULL") {
      const targetDate = body.date ? String(body.date) : undefined;
      const result = await pullAppointmentsFromMoph(targetDate);
      return NextResponse.json(result);
    }

    if (action === "PUSH_SINGLE" && body.appointmentId) {
      const result = await pushAppointmentToMoph(
        String(body.appointmentId),
        "UPDATE"
      );
      return NextResponse.json(result);
    }

    if (action === "PUSH_PENDING") {
      const pending = await prisma.appointment.findMany({
        where: { mophSyncStatus: { in: ["PENDING", "FAILED"] } },
        take: 50,
      });

      let synced = 0;
      let failed = 0;
      for (const appt of pending) {
        const res = await pushAppointmentToMoph(appt.id, "CREATE");
        if (res.ok) synced++;
        else failed++;
      }

      return NextResponse.json({
        ok: true,
        total: pending.length,
        synced,
        failed,
      });
    }

    return NextResponse.json(
      { error: "ระบุ action ไม่ถูกต้อง (รองรับ TEST, PULL, PUSH_SINGLE, PUSH_PENDING)" },
      { status: 400 }
    );
  } catch (err) {
    console.error("MOPH sync error:", err);
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดระหว่างการซิงค์ MOPH" },
      { status: 500 }
    );
  }
}
