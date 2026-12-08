import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffAuth } from "@/lib/auth";
import { bulkSlotsSchema } from "@/lib/validators";

export async function GET(request: Request) {
  const { errorResponse } = await requireStaffAuth();
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(request.url);
  const clinicId = searchParams.get("clinicId");
  const dateFrom =
    searchParams.get("dateFrom") || new Date().toISOString().slice(0, 10);

  const where: Record<string, unknown> = {
    date: { gte: dateFrom },
  };
  if (clinicId) where.clinicId = clinicId;

  const [slots, clinics, dentists] = await Promise.all([
    prisma.appointmentSlot.findMany({
      where,
      include: {
        clinic: { select: { id: true, name: true, code: true } },
        dentist: { select: { id: true, fullName: true, licenseNo: true } },
      },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
      take: 300,
    }),
    prisma.clinic.findMany({
      include: { services: true },
      orderBy: { code: "asc" },
    }),
    prisma.staffUser.findMany({
      where: { role: "DENTIST", active: true },
      select: { id: true, fullName: true, licenseNo: true },
    }),
  ]);

  return NextResponse.json({ slots, clinics, dentists });
}

export async function POST(request: Request) {
  const { errorResponse } = await requireStaffAuth(["ADMIN", "STAFF", "DENTIST"]);
  if (errorResponse) return errorResponse;

  try {
    const raw = await request.json();
    const parsed = bulkSlotsSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "ข้อมูลสร้างตารางเวรไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const { clinicId, dentistId, startDate, endDate, skipWeekends, timeBlocks } =
      parsed.data;

    const start = new Date(`${startDate}T00:00:00`);
    const end = new Date(`${endDate}T00:00:00`);
    if (end < start) {
      return NextResponse.json(
        { error: "วันที่สิ้นสุดต้องไม่น้อยกว่าวันที่เริ่มต้น" },
        { status: 400 }
      );
    }

    let createdCount = 0;
    let skippedCount = 0;

    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const dayOfWeek = d.getDay();
      if (skipWeekends && (dayOfWeek === 0 || dayOfWeek === 6)) continue;

      const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
        2,
        "0"
      )}-${String(d.getDate()).padStart(2, "0")}`;

      for (const block of timeBlocks) {
        try {
          await prisma.appointmentSlot.create({
            data: {
              clinicId,
              dentistId: dentistId || null,
              date: dateStr,
              startTime: block.startTime,
              endTime: block.endTime,
              maxQuota: block.maxQuota,
              status: "OPEN",
            },
          });
          createdCount++;
        } catch {
          // Unique constraint collision -> slot already exists
          skippedCount++;
        }
      }
    }

    return NextResponse.json({ ok: true, createdCount, skippedCount }, { status: 201 });
  } catch (err) {
    console.error("Bulk create slots error:", err);
    return NextResponse.json(
      { error: "ไม่สามารถสร้างตารางเวรได้" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const { errorResponse } = await requireStaffAuth(["ADMIN", "STAFF", "DENTIST"]);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const id = String(body.id || "");
    if (!id) {
      return NextResponse.json({ error: "กรุณาระบุรหัส Slot" }, { status: 400 });
    }

    const updated = await prisma.appointmentSlot.update({
      where: { id },
      data: {
        ...(body.status ? { status: String(body.status) } : {}),
        ...(typeof body.maxQuota === "number"
          ? { maxQuota: Math.max(1, body.maxQuota) }
          : {}),
        ...(body.note !== undefined ? { note: String(body.note) } : {}),
      },
    });

    return NextResponse.json({ slot: updated });
  } catch (err) {
    console.error("Patch slot error:", err);
    return NextResponse.json(
      { error: "ไม่สามารถอัปเดต Slot ได้" },
      { status: 500 }
    );
  }
}
