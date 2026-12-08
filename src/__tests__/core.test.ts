import { describe, it, expect } from "vitest";
import { validateThaiCID, maskCID, formatThaiDate } from "@/lib/validators";
import { buildAppointmentFlexMessage } from "@/lib/line";
import { mapToMophPayload } from "@/lib/moph-adapter";

describe("Thai CID & Format Utilities", () => {
  it("validates valid 13-digit Thai CID checksum", () => {
    expect(validateThaiCID("1100702483912")).toBe(true);
    expect(validateThaiCID("1-1007-02483-91-2")).toBe(true);
  });

  it("rejects invalid Thai CID checksum or length", () => {
    expect(validateThaiCID("1100702483910")).toBe(false);
    expect(validateThaiCID("123456789012")).toBe(false);
    expect(validateThaiCID("abcdefghijklm")).toBe(false);
  });

  it("masks Thai CID safely for PDPA display", () => {
    expect(maskCID("1100702483912")).toBe("1-1007-XXXXX-91-2");
  });

  it("formats ISO date into Thai Buddhist Era string", () => {
    expect(formatThaiDate("2026-12-08")).toBe("8 ธ.ค. 2569");
  });
});

describe("LINE Flex Message Builder", () => {
  it("creates valid Flex Message bubble for CONFIRM and RESCHEDULE", () => {
    const confirmMsg = buildAppointmentFlexMessage("CONFIRM", {
      appointmentId: "appt-1",
      bookingCode: "DENT-20261208-001",
      patientName: "นางสาวสมหญิง ใจงาม",
      clinicName: "คลินิกทันตกรรมทั่วไป",
      serviceName: "ขูดหินปูนและขัดฟัน",
      dentistName: "ทพ.สมชาย ใจดี",
      appointmentDate: "2026-12-08",
      startTime: "09:30",
      endTime: "10:30",
      hospitalName: "กลุ่มงานทันตกรรม (DENTCC)",
    });

    expect(confirmMsg.type).toBe("flex");
    expect(confirmMsg.altText).toContain("DENT-20261208-001");
    expect(confirmMsg.contents.type).toBe("bubble");

    const rescheduleMsg = buildAppointmentFlexMessage("RESCHEDULE", {
      appointmentId: "appt-1",
      bookingCode: "DENT-20261208-001",
      patientName: "นางสาวสมหญิง ใจงาม",
      clinicName: "คลินิกทันตกรรมทั่วไป",
      serviceName: "ขูดหินปูนและขัดฟัน",
      appointmentDate: "2026-12-09",
      startTime: "13:00",
      endTime: "14:00",
      hospitalName: "กลุ่มงานทันตกรรม (DENTCC)",
      rescheduleReason: "เหตุฉุกเฉินในแผนกทันตกรรม",
    });

    expect(rescheduleMsg.altText).toContain("แจ้งเปลี่ยนแปลงเวลานัดหมาย");
    expect(JSON.stringify(rescheduleMsg.contents.body)).toContain(
      "เหตุฉุกเฉินในแผนกทันตกรรม"
    );
  });
});

describe("MOPH Appointment Data Hub Payload Mapper", () => {
  it("maps local appointment to MOPH Open API payload structure", () => {
    const payload = mapToMophPayload("10670", {
      bookingCode: "DENT-20261208-001",
      appointmentDate: "2026-12-08",
      startTime: "09:30",
      endTime: "10:30",
      status: "CONFIRMED",
      symptoms: "ขูดหินปูน",
      patient: {
        cid: "1100702483910",
        fullName: "นางสาวสมหญิง ใจงาม",
        phone: "0812345678",
      },
      clinic: {
        mophClinicCode: "01100",
        name: "คลินิกทันตกรรมทั่วไป",
      },
      service: {
        name: "ขูดหินปูนและขัดฟัน",
      },
    });

    expect(payload).toMatchObject({
      hcode: "10670",
      booking_code: "DENT-20261208-001",
      cid: "1100702483910",
      clinic_code: "01100",
      appointment_date: "2026-12-08",
      start_time: "09:30",
      status: "CONFIRMED",
    });
  });
});
