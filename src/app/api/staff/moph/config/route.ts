import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffAuth } from "@/lib/auth";
import { mophConfigSchema } from "@/lib/validators";

export async function GET() {
  const { errorResponse } = await requireStaffAuth();
  if (errorResponse) return errorResponse;

  const config = await prisma.hospitalConfig.findUnique({
    where: { id: "default" },
  });

  return NextResponse.json({ config });
}

export async function PUT(request: Request) {
  const { errorResponse } = await requireStaffAuth(["ADMIN"]);
  if (errorResponse) return errorResponse;

  try {
    const raw = await request.json();
    const parsed = mophConfigSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "ข้อมูลตั้งค่าไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const updated = await prisma.hospitalConfig.upsert({
      where: { id: "default" },
      update: parsed.data,
      create: { id: "default", ...parsed.data },
    });

    return NextResponse.json({ config: updated });
  } catch (err) {
    console.error("Update MOPH config error:", err);
    return NextResponse.json(
      { error: "ไม่สามารถบันทึกการตั้งค่าได้" },
      { status: 500 }
    );
  }
}
