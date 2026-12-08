import { prisma } from "./prisma";
import { formatThaiDate } from "./validators";

export type NotificationType = "CONFIRM" | "REMINDER" | "RESCHEDULE" | "CANCEL";

export interface AppointmentFlexInput {
  appointmentId: string;
  bookingCode: string;
  patientName: string;
  clinicName: string;
  serviceName: string;
  dentistName?: string | null;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  hospitalName: string;
  rescheduleReason?: string | null;
}

const HEADER_META: Record<
  NotificationType,
  { title: string; color: string; badge: string }
> = {
  CONFIRM: {
    title: "ยืนยันการนัดหมายทันตกรรม",
    color: "#059669",
    badge: "ยืนยันนัดแล้ว",
  },
  REMINDER: {
    title: "แจ้งเตือนนัดหมายวันพรุ่งนี้",
    color: "#0284c7",
    badge: "เตือนนัดหมาย",
  },
  RESCHEDULE: {
    title: "แจ้งเปลี่ยนแปลงเวลานัดหมาย",
    color: "#d97706",
    badge: "เลื่อนนัดหมาย",
  },
  CANCEL: {
    title: "แจ้งยกเลิกการนัดหมาย",
    color: "#dc2626",
    badge: "ยกเลิกนัด",
  },
};

/**
 * Build a LINE Messaging API Flex Message bubble for appointment notifications.
 */
export function buildAppointmentFlexMessage(
  type: NotificationType,
  input: AppointmentFlexInput
) {
  const meta = HEADER_META[type];
  const thaiDate = formatThaiDate(input.appointmentDate);

  const detailRows = [
    { label: "รหัสนัด", value: input.bookingCode },
    { label: "ผู้รับบริการ", value: input.patientName },
    { label: "คลินิก", value: input.clinicName },
    { label: "บริการ", value: input.serviceName },
    { label: "วันที่นัด", value: thaiDate },
    { label: "เวลา", value: `${input.startTime} - ${input.endTime} น.` },
  ];

  if (input.dentistName) {
    detailRows.push({ label: "ทันตแพทย์", value: input.dentistName });
  }
  if (input.rescheduleReason) {
    detailRows.push({ label: "หมายเหตุ/เหตุผล", value: input.rescheduleReason });
  }

  return {
    type: "flex",
    altText: `${meta.title} (${input.bookingCode}) วันที่ ${thaiDate} เวลา ${input.startTime} น.`,
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: meta.color,
        paddingAll: "16px",
        contents: [
          {
            type: "text",
            text: meta.badge,
            color: "#ffffff",
            size: "xs",
            weight: "bold",
          },
          {
            type: "text",
            text: meta.title,
            color: "#ffffff",
            size: "lg",
            weight: "bold",
            margin: "xs",
          },
          {
            type: "text",
            text: input.hospitalName,
            color: "#e2f7f0",
            size: "xs",
            margin: "xs",
            wrap: true,
          },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "16px",
        contents: detailRows.map((row) => ({
          type: "box",
          layout: "baseline",
          spacing: "sm",
          contents: [
            {
              type: "text",
              text: row.label,
              color: "#64748b",
              size: "sm",
              flex: 3,
            },
            {
              type: "text",
              text: row.value,
              color: "#0f172a",
              size: "sm",
              weight: row.label === "รหัสนัด" ? "bold" : "regular",
              flex: 5,
              wrap: true,
            },
          ],
        })),
      },
      footer: {
        type: "box",
        layout: "vertical",
        contents: [
          {
            type: "text",
            text: "กรุณามาก่อนเวลานัด 15 นาที พร้อมบัตรประชาชน",
            size: "xs",
            color: "#64748b",
            align: "center",
            wrap: true,
          },
        ],
      },
    },
  };
}

/**
 * Send LINE Flex Message (or log in SANDBOX mode) and record NotificationLog.
 */
export async function sendLineAppointmentNotification(params: {
  type: NotificationType;
  lineUserId?: string | null;
  input: AppointmentFlexInput;
}) {
  const { type, lineUserId, input } = params;
  const targetUserId = lineUserId || "NO_LINE_USER_ID";
  const flexMessage = buildAppointmentFlexMessage(type, input);
  const title = `${HEADER_META[type].title} (${input.bookingCode})`;

  const config = await prisma.hospitalConfig.findUnique({
    where: { id: "default" },
  });

  const lineMode = config?.lineMode || process.env.LINE_MODE || "SANDBOX";
  const channelToken =
    config?.lineChannelToken || process.env.LINE_CHANNEL_ACCESS_TOKEN || "";

  let status: "SENT" | "SANDBOX" | "FAILED" = "SANDBOX";
  let errorMessage: string | null = null;

  if (lineMode === "LIVE" && channelToken && lineUserId) {
    try {
      const res = await fetch("https://api.line.me/v2/bot/message/push", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${channelToken}`,
        },
        body: JSON.stringify({
          to: lineUserId,
          messages: [flexMessage],
        }),
      });

      if (res.ok) {
        status = "SENT";
      } else {
        status = "FAILED";
        errorMessage = `LINE API HTTP ${res.status}: ${await res.text()}`;
      }
    } catch (err) {
      status = "FAILED";
      errorMessage = err instanceof Error ? err.message : "Unknown LINE error";
    }
  }

  return prisma.notificationLog.create({
    data: {
      appointmentId: input.appointmentId,
      lineUserId: targetUserId,
      type,
      status,
      title,
      messagePayload: JSON.stringify(flexMessage),
      errorMessage,
    },
  });
}
