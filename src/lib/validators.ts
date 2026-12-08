import { z } from "zod";

/**
 * Validate 13-digit Thai National ID (CID) using official checksum algorithm.
 */
export function validateThaiCID(rawCid: string): boolean {
  const cid = rawCid.replace(/\D/g, "");
  if (!/^\d{13}$/.test(cid)) return false;

  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += parseInt(cid.charAt(i), 10) * (13 - i);
  }
  const checkDigit = (11 - (sum % 11)) % 10;
  return checkDigit === parseInt(cid.charAt(12), 10);
}

/**
 * Mask 13-digit Thai CID for PDPA-safe display: 1-1007-XXXXX-91-0
 */
export function maskCID(rawCid: string): string {
  const cid = rawCid.replace(/\D/g, "");
  if (cid.length !== 13) return rawCid;
  return `${cid.slice(0, 1)}-${cid.slice(1, 5)}-XXXXX-${cid.slice(10, 12)}-${cid.slice(12)}`;
}

/**
 * Format Thai date (YYYY-MM-DD) into human-readable Thai Buddhist Era string.
 */
export function formatThaiDate(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split("-").map(Number);
  const months = [
    "ม.ค.",
    "ก.พ.",
    "มี.ค.",
    "เม.ย.",
    "พ.ค.",
    "มิ.ย.",
    "ก.ค.",
    "ส.ค.",
    "ก.ย.",
    "ต.ค.",
    "พ.ย.",
    "ธ.ค.",
  ];
  return `${d} ${months[m - 1]} ${y + 543}`;
}

export const HEALTH_RIGHTS = [
  "สิทธิบัตรทอง (30 บาท)",
  "สิทธิประกันสังคม",
  "สิทธิข้าราชการ / รัฐวิสาหกิจ",
  "ชำระเงินเอง",
  "สิทธิอื่นๆ",
] as const;

export const createAppointmentSchema = z.object({
  clinicId: z.string().min(1, "กรุณาเลือกคลินิก"),
  serviceId: z.string().min(1, "กรุณาเลือกบริการ/หัตถการ"),
  slotId: z.string().min(1, "กรุณาเลือกช่วงเวลานัดหมาย"),
  cid: z
    .string()
    .transform((v) => v.replace(/\D/g, ""))
    .refine((v) => validateThaiCID(v), {
      message: "เลขบัตรประชาชน 13 หลักไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง",
    }),
  fullName: z.string().trim().min(2, "กรุณากรอกชื่อ-นามสกุล"),
  phone: z
    .string()
    .transform((v) => v.replace(/\D/g, ""))
    .refine((v) => /^0\d{8,9}$/.test(v), {
      message: "เบอร์โทรศัพท์ไม่ถูกต้อง (ต้องขึ้นต้นด้วย 0 ความยาว 9-10 หลัก)",
    }),
  healthRight: z.string().trim().min(1).default("สิทธิบัตรทอง (30 บาท)"),
  symptoms: z.string().trim().max(500).optional().default(""),
  lineUserId: z.string().trim().optional(),
  lineDisplayName: z.string().trim().optional(),
  source: z
    .enum(["LINE_LIFF", "MOPH_HUB", "STAFF_PORTAL"])
    .optional()
    .default("LINE_LIFF"),
});

export const updateAppointmentSchema = z.object({
  status: z
    .enum(["CONFIRMED", "CHECKED_IN", "COMPLETED", "RESCHEDULED", "CANCELLED"])
    .optional(),
  newSlotId: z.string().min(1).optional(),
  rescheduleReason: z.string().trim().max(300).optional(),
  symptoms: z.string().trim().max(500).optional(),
});

export const bulkSlotsSchema = z.object({
  clinicId: z.string().min(1),
  dentistId: z.string().optional().nullable(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  skipWeekends: z.boolean().optional().default(true),
  timeBlocks: z
    .array(
      z.object({
        startTime: z.string().regex(/^\d{2}:\d{2}$/),
        endTime: z.string().regex(/^\d{2}:\d{2}$/),
        maxQuota: z.number().int().min(1).max(50),
      })
    )
    .min(1),
});

export const mophConfigSchema = z.object({
  hcode: z.string().regex(/^\d{5}$/, "รหัสสถานพยาบาลต้องเป็นตัวเลข 5 หลัก"),
  hospitalName: z.string().trim().min(2),
  phone: z.string().trim().optional().default(""),
  address: z.string().trim().optional().default(""),
  mophMode: z.enum(["SANDBOX", "LIVE"]),
  mophApiBaseUrl: z.string().url("URL ของ MOPH API ไม่ถูกต้อง"),
  mophApiToken: z.string().optional().default(""),
  mophPushPath: z.string().trim().min(1).default("/appointments"),
  mophPullPath: z.string().trim().min(1).default("/appointments/sync"),
  lineMode: z.enum(["SANDBOX", "LIVE"]),
  lineLiffId: z.string().trim().optional().default(""),
  lineChannelToken: z.string().trim().optional().default(""),
});
