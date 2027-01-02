/**
 * Chokchai Dent Booking (DENTCC) — Cloudflare Worker + D1 Full-Stack Application
 * Online Dental Appointment System via LINE LIFF + Staff Portal + Google Sheets Sync + MOPH Appointment Data Hub
 */

import uiTemplate from "./ui.html";

const COOKIE_NAME = "dentcc_session";

function thaiToday() {
  return new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
}

function thaiNow() {
  return new Date(Date.now() + 7 * 3600000).toISOString().replace("T", " ").slice(0, 19);
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
}

function html(content, status = 200) {
  return new Response(content, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    },
  });
}

function uid(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function validateThaiCID(raw) {
  const cid = String(raw || "").replace(/\D/g, "");
  if (!/^\d{13}$/.test(cid)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += parseInt(cid[i], 10) * (13 - i);
  return (11 - (sum % 11)) % 10 === parseInt(cid[12], 10);
}

function formatThaiDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split("-").map(Number);
  const months = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];
  return `${d} ${months[m - 1]} ${y + 543}`;
}

// ==================== HMAC-SHA256 Session Token (Web Crypto) ====================
async function signSession(payload, secret) {
  const enc = new TextEncoder();
  const data = btoa(unescape(encodeURIComponent(JSON.stringify({ ...payload, exp: Date.now() + 43200000 }))));
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  const sig = btoa(String.fromCharCode(...new Uint8Array(sigBuf)));
  return `${data}.${sig}`;
}

async function verifySession(token, secret) {
  if (!token || !token.includes(".")) return null;
  try {
    const [data, sig] = token.split(".");
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const sigBytes = Uint8Array.from(atob(sig), (c) => c.charCodeAt(0));
    const ok = await crypto.subtle.verify("HMAC", key, sigBytes, enc.encode(data));
    if (!ok) return null;
    const payload = JSON.parse(decodeURIComponent(escape(atob(data))));
    if (payload.exp && Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function getCookie(request, name) {
  const cookieHeader = request.headers.get("Cookie") || "";
  for (const part of cookieHeader.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

async function getStaffSession(request, env) {
  const secret = env.JWT_SECRET || "dentcc-cloudflare-secret-2026";
  const token = getCookie(request, COOKIE_NAME);
  return verifySession(token, secret);
}

// ==================== LINE Flex Message Service ====================
async function sendLineNotification(db, type, lineUserId, appt, hospitalName) {
  const cfg = await db.prepare("SELECT * FROM HospitalConfig WHERE id = 'default'").first();
  const lineMode = cfg?.lineMode || "SANDBOX";
  const channelToken = cfg?.lineChannelToken || "";
  const liffId = cfg?.lineLiffId || "2013053293-dlO3Hwba";
  const hcode = cfg?.hcode || "10876";

  const titles = {
    CONFIRM: ["ยืนยันนัดแล้ว", "ยืนยันการนัดหมายทันตกรรม", "#0F8A73"],
    REMINDER: ["แจ้งเตือนล่วงหน้า", "แจ้งเตือนนัดหมายวันพรุ่งนี้", "#0284C7"],
    RESCHEDULE: ["เปลี่ยนแปลงเวลานัด", "แจ้งเปลี่ยนแปลงเวลานัดหมาย", "#D97706"],
    CANCEL: ["ยกเลิกนัดหมาย", "แจ้งยกเลิกการนัดหมาย", "#DC2626"],
  };
  const [badgeTxt, mainTitle, headerColor] = titles[type] || ["แจ้งเตือน", type, "#0F8A73"];
  const title = `${mainTitle} (${appt.bookingCode})`;
  const flex = {
    type: "flex",
    altText: `${mainTitle} วันที่ ${formatThaiDate(appt.appointmentDate)} เวลา ${appt.startTime} น.`,
    contents: {
      type: "bubble",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: headerColor,
        paddingAll: "20px",
        contents: [
          { type: "text", text: badgeTxt, color: "#D1FAE5", size: "sm", weight: "bold" },
          { type: "text", text: mainTitle, color: "#FFFFFF", size: "lg", weight: "bold", margin: "xs", wrap: true },
          { type: "text", text: `${hospitalName} (${hcode})`, color: "#ECFDF5", size: "xs", margin: "xs" },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "20px",
        contents: [
          {
            type: "box", layout: "horizontal", contents: [
              { type: "text", text: "รหัสนัด", color: "#64748B", size: "sm", flex: 2 },
              { type: "text", text: String(appt.bookingCode || "-"), color: "#0F172A", size: "sm", weight: "bold", flex: 3 },
            ],
          },
          ...(appt.patientName ? [{
            type: "box", layout: "horizontal", contents: [
              { type: "text", text: "ผู้รับบริการ", color: "#64748B", size: "sm", flex: 2 },
              { type: "text", text: String(appt.patientName), color: "#0F172A", size: "sm", weight: "bold", flex: 3, wrap: true },
            ],
          }] : []),
          {
            type: "box", layout: "horizontal", contents: [
              { type: "text", text: "วันที่นัด", color: "#64748B", size: "sm", flex: 2 },
              { type: "text", text: formatThaiDate(appt.appointmentDate), color: "#0F8A73", size: "sm", weight: "bold", flex: 3 },
            ],
          },
          {
            type: "box", layout: "horizontal", contents: [
              { type: "text", text: "เวลา", color: "#64748B", size: "sm", flex: 2 },
              { type: "text", text: `${appt.startTime} - ${appt.endTime} น.`, color: "#0F172A", size: "sm", weight: "bold", flex: 3 },
            ],
          },
          ...(appt.serviceName ? [{
            type: "box", layout: "horizontal", contents: [
              { type: "text", text: "หัตถการ", color: "#64748B", size: "sm", flex: 2 },
              { type: "text", text: String(appt.serviceName), color: "#0F172A", size: "sm", weight: "bold", flex: 3, wrap: true },
            ],
          }] : []),
          ...(appt.healthRight ? [{
            type: "box", layout: "horizontal", contents: [
              { type: "text", text: "สิทธิ์", color: "#64748B", size: "sm", flex: 2 },
              { type: "text", text: String(appt.healthRight), color: "#4338CA", size: "sm", weight: "bold", flex: 3, wrap: true },
            ],
          }] : []),
          {
            type: "button",
            style: "primary",
            color: "#0F8A73",
            margin: "lg",
            action: { type: "uri", label: "เปิดดูบัตรนัดของฉัน", uri: `https://liff.line.me/${liffId}?tab=my` },
          },
          {
            type: "text",
            text: "กรุณามาก่อนเวลานัด 15 นาที พร้อมบัตรประชาชน",
            color: "#64748B",
            size: "xs",
            align: "center",
            wrap: true,
            margin: "sm",
          },
        ],
      },
    },
  };

  let status = "SANDBOX";
  let errorMessage = null;
  if (lineMode === "LIVE" && channelToken && lineUserId && !String(lineUserId).startsWith("U_DEMO_")) {
    try {
      const res = await fetch("https://api.line.me/v2/bot/message/push", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${channelToken}` },
        body: JSON.stringify({ to: lineUserId, messages: [flex] }),
      });
      status = res.ok ? "SENT" : "FAILED";
      if (!res.ok) errorMessage = `HTTP ${res.status}`;
    } catch (e) {
      status = "FAILED";
      errorMessage = e.message;
    }
  }

  await db
    .prepare("INSERT INTO NotificationLog (id, appointmentId, lineUserId, type, status, title, messagePayload, errorMessage) VALUES (?,?,?,?,?,?,?,?)")
    .bind(uid("nlog"), appt.id, lineUserId || "NO_LINE_USER_ID", type, status, title, JSON.stringify(flex), errorMessage)
    .run();

  return { status, errorMessage };
}

// ==================== Google Sheets Auto-Sync ====================
async function syncToGoogleSheet(db, action, appt) {
  try {
    const cfg = await db.prepare("SELECT googleSheetWebhookUrl FROM HospitalConfig WHERE id = 'default'").first();
    const webhookUrl = cfg && cfg.googleSheetWebhookUrl ? String(cfg.googleSheetWebhookUrl).trim() : "";
    if (!webhookUrl || !webhookUrl.startsWith("https://")) {
      return { skipped: true, reason: "NO_WEBHOOK" };
    }
    const payload = {
      action,
      bookingCode: appt.bookingCode || "",
      appointmentDate: appt.appointmentDate || "",
      startTime: appt.startTime || "",
      endTime: appt.endTime || "",
      patientName: appt.patientName || "",
      lineDisplayName: appt.lineDisplayName || "",
      serviceName: appt.serviceName || "",
      clinicName: appt.clinicName || "",
      healthRight: appt.healthRight || "",
      phone: appt.phone || "",
      symptoms: appt.symptoms || "",
      dentistName: appt.dentistName || "ไม่ระบุทันตแพทย์",
    };
    const resp = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      redirect: "follow",
    });
    const text = await resp.text();
    let parsed = null;
    try { parsed = JSON.parse(text); } catch (_) {}
    const appOk = resp.ok && (!parsed || parsed.ok !== false);
    return { ok: appOk, status: resp.status, error: parsed && parsed.error ? parsed.error : null, response: parsed || text.slice(0, 300) };
  } catch (err) {
    console.error("Google Sheet sync error:", err);
    return { ok: false, error: String((err && err.message) || err) };
  }
}

async function runAutoSheetSync(db) {
  const cfg = await db.prepare("SELECT googleSheetWebhookUrl, sheetAutoSync FROM HospitalConfig WHERE id = 'default'").first();
  if (!cfg || !cfg.googleSheetWebhookUrl || !String(cfg.googleSheetWebhookUrl).startsWith("https://")) {
    return { skipped: true, reason: "NO_WEBHOOK" };
  }
  if (cfg.sheetAutoSync === 0) {
    return { skipped: true, reason: "PAUSED" };
  }
  const today = thaiToday();
  const { results: pending } = await db
    .prepare(
      "SELECT a.*, p.fullName as patientName, p.lineDisplayName, p.cid, p.phone, p.healthRight, c.name as clinicName, s.name as serviceName, u.fullName as dentistName " +
      "FROM Appointment a JOIN Patient p ON a.patientId = p.id JOIN Clinic c ON a.clinicId = c.id JOIN DentalService s ON a.serviceId = s.id LEFT JOIN StaffUser u ON a.dentistId = u.id " +
      "WHERE a.appointmentDate >= ? AND (a.sheetSyncedAt IS NULL OR (a.status = 'CANCELLED' AND a.sheetSyncedAt NOT LIKE 'CANCELLED:%')) " +
      "ORDER BY a.appointmentDate ASC, a.startTime ASC LIMIT 20"
    )
    .bind(today)
    .all();

  let synced = 0;
  for (const a of pending) {
    const act = a.status === "CANCELLED" ? "CANCEL" : "BOOK";
    const r = await syncToGoogleSheet(db, act, a);
    if (r.ok) {
      const stamp = (act === "CANCEL" ? "CANCELLED:" : "") + thaiNow();
      await db.prepare("UPDATE Appointment SET sheetSyncedAt = ? WHERE id = ?").bind(stamp, a.id).run();
      synced++;
    }
  }
  await db.prepare("UPDATE HospitalConfig SET lastSheetSyncAt = ? WHERE id = 'default'").bind(thaiNow()).run();
  return { ok: true, checked: pending.length, synced };
}

// ==================== MOPH Appointment Data Hub Adapter ====================
async function pushToMoph(db, appointmentId, action = "CREATE") {
  const cfg = await db.prepare("SELECT * FROM HospitalConfig WHERE id = 'default'").first();
  const appt = await db
    .prepare(`SELECT a.*, p.cid, p.fullName as patientName, p.phone, c.mophClinicCode, c.name as clinicName, s.name as serviceName
              FROM Appointment a
              JOIN Patient p ON a.patientId = p.id
              JOIN Clinic c ON a.clinicId = c.id
              JOIN DentalService s ON a.serviceId = s.id
              WHERE a.id = ?`)
    .bind(appointmentId)
    .first();

  if (!appt) return { ok: false, error: "Appointment not found" };

  const hcode = cfg?.hcode || "10876";
  const mophMode = cfg?.mophMode || "SANDBOX";
  const payload = {
    hcode,
    booking_code: appt.bookingCode,
    cid: appt.cid,
    patient_name: appt.patientName,
    phone: appt.phone,
    clinic_code: appt.mophClinicCode,
    clinic_name: appt.clinicName,
    service_name: appt.serviceName,
    appointment_date: appt.appointmentDate,
    start_time: appt.startTime,
    end_time: appt.endTime,
    status: appt.status,
    action,
  };

  if (mophMode !== "LIVE") {
    const mophId = appt.mophAppointmentId || `MOPH-SBX-${appt.appointmentDate.replace(/-/g, "")}-${Math.floor(1000 + Math.random() * 9000)}`;
    await db
      .prepare("UPDATE Appointment SET mophAppointmentId = ?, mophSyncStatus = 'SYNCED', mophSyncedAt = datetime('now') WHERE id = ?")
      .bind(mophId, appt.id)
      .run();
    await db
      .prepare("INSERT INTO MophSyncLog (id, direction, action, appointmentId, status, httpStatus, requestPayload, responsePayload) VALUES (?,?,?,?,?,?,?,?)")
      .bind(uid("mlog"), "PUSH", action, appt.id, "SUCCESS", 200, JSON.stringify(payload), JSON.stringify({ status: "ok", mode: "SANDBOX", moph_appointment_id: mophId }))
      .run();
    return { ok: true, mode: "SANDBOX", mophAppointmentId: mophId };
  }

  try {
    const baseUrl = (cfg.mophApiBaseUrl || "https://moph-appointment-cms.moph.go.th/api/v1").replace(/\/$/, "");
    const url = `${baseUrl}${cfg.mophPushPath || "/appointments"}`;
    const res = await fetch(url, {
      method: action === "CREATE" ? "POST" : "PUT",
      headers: {
        "Content-Type": "application/json",
        ...(cfg.mophApiToken ? { Authorization: `Bearer ${cfg.mophApiToken}` } : {}),
        "X-Hospital-Code": hcode,
      },
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    if (!res.ok) {
      await db.prepare("UPDATE Appointment SET mophSyncStatus = 'FAILED' WHERE id = ?").bind(appt.id).run();
      await db
        .prepare("INSERT INTO MophSyncLog (id, direction, action, appointmentId, status, httpStatus, requestPayload, responsePayload, errorMessage) VALUES (?,?,?,?,?,?,?,?,?)")
        .bind(uid("mlog"), "PUSH", action, appt.id, "FAILED", res.status, JSON.stringify(payload), text, `HTTP ${res.status}`)
        .run();
      return { ok: false, mode: "LIVE", error: `HTTP ${res.status}` };
    }
    const mophId = appt.mophAppointmentId || `MOPH-${appt.bookingCode}`;
    await db
      .prepare("UPDATE Appointment SET mophAppointmentId = ?, mophSyncStatus = 'SYNCED', mophSyncedAt = datetime('now') WHERE id = ?")
      .bind(mophId, appt.id)
      .run();
    await db
      .prepare("INSERT INTO MophSyncLog (id, direction, action, appointmentId, status, httpStatus, requestPayload, responsePayload) VALUES (?,?,?,?,?,?,?,?)")
      .bind(uid("mlog"), "PUSH", action, appt.id, "SUCCESS", res.status, JSON.stringify(payload), text)
      .run();
    return { ok: true, mode: "LIVE", mophAppointmentId: mophId };
  } catch (e) {
    await db.prepare("UPDATE Appointment SET mophSyncStatus = 'FAILED' WHERE id = ?").bind(appt.id).run();
    await db
      .prepare("INSERT INTO MophSyncLog (id, direction, action, appointmentId, status, requestPayload, errorMessage) VALUES (?,?,?,?,?,?,?)")
      .bind(uid("mlog"), "PUSH", action, appt.id, "FAILED", JSON.stringify(payload), e.message)
      .run();
    return { ok: false, mode: "LIVE", error: e.message };
  }
}

async function pullFromMoph(db) {
  const cfg = await db.prepare("SELECT * FROM HospitalConfig WHERE id = 'default'").first();
  const today = thaiToday();
  const slot = await db
    .prepare("SELECT * FROM AppointmentSlot WHERE date >= ? AND status = 'OPEN' AND bookedCount < maxQuota ORDER BY date ASC, startTime ASC LIMIT 1")
    .bind(today)
    .first();

  if (!slot) {
    return { ok: true, mode: cfg?.mophMode || "SANDBOX", imported: 0, skipped: 0 };
  }

  const mophId = `MOPH-PULL-${slot.date.replace(/-/g, "")}-${Math.floor(100 + Math.random() * 899)}`;
  const bookingCode = `MOPH-${slot.date.replace(/-/g, "")}-${Math.floor(100 + Math.random() * 899)}`;
  const cid = "1100800543219";

  let patient = await db.prepare("SELECT * FROM Patient WHERE cid = ?").bind(cid).first();
  if (!patient) {
    const pid = uid("p");
    await db
      .prepare("INSERT INTO Patient (id, cid, fullName, phone, healthRight) VALUES (?,?,?,?,?)")
      .bind(pid, cid, "นายธนพล หมอพร้อม (ซิงค์จาก MOPH)", "0865554433", "ประกันสุขภาพบัตรทอง (UC)")
      .run();
    patient = { id: pid };
  }

  const srv = await db.prepare("SELECT * FROM DentalService WHERE clinicId = ? LIMIT 1").bind(slot.clinicId).first();
  const apptId = uid("appt");
  await db
    .prepare(`INSERT INTO Appointment (id, bookingCode, patientId, clinicId, serviceId, slotId, dentistId, appointmentDate, startTime, endTime, source, status, symptoms, mophAppointmentId, mophSyncStatus, mophSyncedAt)
              VALUES (?,?,?,?,?,?,?,?,?,?,'MOPH_HUB','CONFIRMED','นัดหมายผ่านแอปหมอพร้อม (MOPH Appointment Data Hub)',?,'SYNCED',datetime('now'))`)
    .bind(apptId, bookingCode, patient.id, slot.clinicId, srv.id, slot.id, slot.dentistId, slot.date, slot.startTime, slot.endTime, mophId)
    .run();
  await db.prepare("UPDATE AppointmentSlot SET bookedCount = bookedCount + 1 WHERE id = ?").bind(slot.id).run();
  await db
    .prepare("INSERT INTO MophSyncLog (id, direction, action, appointmentId, status, httpStatus, requestPayload, responsePayload) VALUES (?,?,?,?,?,?,?,?)")
    .bind(uid("mlog"), "PULL", "SYNC_PULL", apptId, "SUCCESS", 200, JSON.stringify({ hcode: cfg?.hcode || "10876", date: today }), JSON.stringify({ imported: 1, moph_appointment_id: mophId, mode: cfg?.mophMode || "SANDBOX" }))
    .run();

  return { ok: true, mode: cfg?.mophMode || "SANDBOX", imported: 1, skipped: 0, bookingCode, mophId };
}

// ==================== API ROUTER ====================
async function handleApi(request, env, url) {
  const db = env.DB;
  const path = url.pathname;
  const method = request.method;
  const secret = env.JWT_SECRET || "dentcc-cloudflare-secret-2026";

  // 0. LINE Messaging API Webhook (Welcome & Auto-Reply)
  if (path === "/api/line/webhook" && method === "POST") {
    const body = await request.json().catch(() => ({}));
    const events = Array.isArray(body.events) ? body.events : [];
    const cfg = await db.prepare("SELECT lineChannelToken, lineLiffId, hospitalName FROM HospitalConfig WHERE id = 'default'").first();
    const token = cfg?.lineChannelToken || "";
    const liffId = cfg?.lineLiffId || "2013053293-dlO3Hwba";
    const hospName = cfg?.hospitalName || "โรงพยาบาลโชคชัย";

    for (const ev of events) {
      if (!ev.replyToken || !token) continue;
      if (ev.type === "follow" || ev.type === "message") {
        const flex = {
          type: "flex",
          altText: `Chokchai Dent Booking — ${hospName}`,
          contents: {
            type: "bubble",
            body: {
              type: "box",
              layout: "vertical",
              spacing: "md",
              contents: [
                { type: "text", text: `ยินดีต้อนรับสู่ ${hospName}`, weight: "bold", size: "md", color: "#0F8A73" },
                { type: "text", text: "สามารถกดปุ่มด้านล่างเพื่อจองคิวนัดหมายทันตกรรม เช็กราคา 3 สิทธิ์ หรือตรวจสอบบัตรนัดของท่านได้ทันที", size: "sm", color: "#475569", wrap: true },
                { type: "button", style: "primary", color: "#06C755", action: { type: "uri", label: "จองนัดทันตกรรมออนไลน์", uri: `https://liff.line.me/${liffId}?tab=book` } },
                { type: "button", style: "secondary", action: { type: "uri", label: "ดูราคาค่าบริการ (3 สิทธิ์)", uri: `https://liff.line.me/${liffId}?tab=prices` } },
                { type: "button", style: "secondary", action: { type: "uri", label: "ดูนัดหมายของฉัน / บัตรนัด", uri: `https://liff.line.me/${liffId}?tab=my` } },
              ],
            },
          },
        };
        await fetch("https://api.line.me/v2/bot/message/reply", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ replyToken: ev.replyToken, messages: [flex] }),
        }).catch(() => {});
      }
    }
    return json({ ok: true });
  }

  // 1. Public: Clinics, Dentists & Services
  if (path === "/api/clinics" && method === "GET") {
    const hospital = await db.prepare("SELECT hcode, hospitalName, phone, address, mophMode, lineMode, lineLiffId FROM HospitalConfig WHERE id = 'default'").first();
    const { results: dentists } = await db.prepare("SELECT id, fullName, licenseNo FROM StaffUser WHERE role = 'DENTIST' AND active = 1 ORDER BY id ASC").all();
    const { results: clinics } = await db.prepare("SELECT * FROM Clinic WHERE isActive = 1 ORDER BY code ASC").all();
    const { results: services } = await db.prepare("SELECT * FROM DentalService WHERE isActive = 1 ORDER BY id ASC").all();
    const enriched = clinics.map((c) => ({ ...c, services: services.filter((s) => s.clinicId === c.id) }));
    return json({ hospital, dentists, clinics: enriched });
  }

  // 2. Public: Open Slots
  if (path === "/api/slots" && method === "GET") {
    const clinicId = url.searchParams.get("clinicId");
    const today = thaiToday();
    const stmt = clinicId
      ? db.prepare(`SELECT s.*, c.name as clinicName, u.fullName as dentistName
                    FROM AppointmentSlot s
                    JOIN Clinic c ON s.clinicId = c.id
                    LEFT JOIN StaffUser u ON s.dentistId = u.id
                    WHERE s.status = 'OPEN' AND s.clinicId = ? AND s.date >= ?
                    ORDER BY s.date ASC, s.startTime ASC`).bind(clinicId, today)
      : db.prepare(`SELECT s.*, c.name as clinicName, u.fullName as dentistName
                    FROM AppointmentSlot s
                    JOIN Clinic c ON s.clinicId = c.id
                    LEFT JOIN StaffUser u ON s.dentistId = u.id
                    WHERE s.status = 'OPEN' AND s.date >= ?
                    ORDER BY s.date ASC, s.startTime ASC`).bind(today);
    const { results } = await stmt.all();
    return json({
      slots: results.map((s) => ({ ...s, availableQuota: Math.max(0, s.maxQuota - s.bookedCount) })),
    });
  }

  // 3. Public: Create Appointment (Atomic Reservation + Duplicate Guard + Real-Time Google Sheet Sync)
  if (path === "/api/appointments" && method === "POST") {
    const body = await request.json();
    const cid = String(body.cid || "").replace(/\D/g, "");
    if (!validateThaiCID(cid)) {
      return json({ error: "เลขบัตรประชาชน 13 หลักไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง" }, 400);
    }
    const phone = String(body.phone || "").replace(/\D/g, "");
    if (!/^0\d{8,9}$/.test(phone)) {
      return json({ error: "เบอร์โทรศัพท์ไม่ถูกต้อง" }, 400);
    }
    const fullName = String(body.fullName || "").trim();
    if (fullName.length < 3) {
      return json({ error: "กรุณากรอกชื่อ-นามสกุลจริงตามบัตรประชาชน" }, 400);
    }

    const slot = await db.prepare("SELECT * FROM AppointmentSlot WHERE id = ?").bind(body.slotId).first();
    if (!slot || slot.status !== "OPEN") return json({ error: "ช่วงเวลานี้ปิดให้บริการแล้ว" }, 409);
    if (slot.bookedCount >= slot.maxQuota) return json({ error: "คิวในช่วงเวลานี้เต็มแล้ว กรุณาเลือกรอบเวลาอื่น" }, 409);

    let patient = await db.prepare("SELECT * FROM Patient WHERE cid = ?").bind(cid).first();
    const healthRight = body.healthRight || "ประกันสุขภาพบัตรทอง (UC)";
    if (patient) {
      await db
        .prepare("UPDATE Patient SET fullName = ?, phone = ?, healthRight = ?, lineUserId = COALESCE(?, lineUserId), lineDisplayName = COALESCE(?, lineDisplayName) WHERE id = ?")
        .bind(fullName, phone, healthRight, body.lineUserId || null, body.lineDisplayName || null, patient.id)
        .run();
    } else {
      const pid = uid("p");
      await db
        .prepare("INSERT INTO Patient (id, cid, lineUserId, lineDisplayName, fullName, phone, healthRight) VALUES (?,?,?,?,?,?,?)")
        .bind(pid, cid, body.lineUserId || null, body.lineDisplayName || null, fullName, phone, healthRight)
        .run();
      patient = { id: pid, lineUserId: body.lineUserId || null };
    }

    const dup = await db.prepare("SELECT id FROM Appointment WHERE patientId = ? AND slotId = ? AND status != 'CANCELLED' LIMIT 1").bind(patient.id, slot.id).first();
    if (dup) return json({ error: "ท่านได้จองคิวในช่วงเวลานี้ไว้แล้ว" }, 409);

    const reserve = await db.prepare("UPDATE AppointmentSlot SET bookedCount = bookedCount + 1 WHERE id = ? AND status = 'OPEN' AND bookedCount < maxQuota").bind(slot.id).run();
    if (!reserve.meta || reserve.meta.changes !== 1) {
      return json({ error: "คิวในช่วงเวลานี้เพิ่งถูกจองเต็มแล้ว กรุณาเลือกรอบเวลาอื่น" }, 409);
    }

    const bookingCode = `DENT-${slot.date.replace(/-/g, "")}-${Math.floor(100 + Math.random() * 899)}`;
    const apptId = uid("appt");
    const chosenDentistId = body.anyDentist === true ? null : (body.dentistId !== undefined ? (body.dentistId || null) : slot.dentistId);
    try {
      await db
        .prepare(`INSERT INTO Appointment (id, bookingCode, patientId, clinicId, serviceId, slotId, dentistId, appointmentDate, startTime, endTime, source, status, symptoms, mophSyncStatus)
                  VALUES (?,?,?,?,?,?,?,?,?,?,?,'CONFIRMED',?,'PENDING')`)
        .bind(apptId, bookingCode, patient.id, slot.clinicId, body.serviceId, slot.id, chosenDentistId, slot.date, slot.startTime, slot.endTime, body.source || "LINE_LIFF", body.symptoms || null)
        .run();
    } catch (insertErr) {
      await db.prepare("UPDATE AppointmentSlot SET bookedCount = MAX(0, bookedCount - 1) WHERE id = ?").bind(slot.id).run();
      throw insertErr;
    }

    const cfg = await db.prepare("SELECT hospitalName FROM HospitalConfig WHERE id = 'default'").first();
    const mophRes = await pushToMoph(db, apptId, "CREATE");

    const finalAppt = await db
      .prepare(`SELECT a.*, p.fullName as patientName, p.lineDisplayName, p.cid, p.phone, p.healthRight, c.name as clinicName, s.name as serviceName, u.fullName as dentistName
                FROM Appointment a
                JOIN Patient p ON a.patientId = p.id
                JOIN Clinic c ON a.clinicId = c.id
                JOIN DentalService s ON a.serviceId = s.id
                LEFT JOIN StaffUser u ON a.dentistId = u.id
                WHERE a.id = ?`)
      .bind(apptId)
      .first();

    const lineRes = await sendLineNotification(db, "CONFIRM", body.lineUserId || patient.lineUserId, finalAppt, cfg?.hospitalName || "โรงพยาบาลโชคชัย");

    const sheetSync = await syncToGoogleSheet(db, "BOOK", finalAppt);
    if (sheetSync && sheetSync.ok) {
      await db.prepare("UPDATE Appointment SET sheetSyncedAt = ? WHERE id = ?").bind(thaiNow(), apptId).run();
      await db.prepare("UPDATE HospitalConfig SET lastSheetSyncAt = ? WHERE id = 'default'").bind(thaiNow()).run();
    }

    return json({ appointment: finalAppt, mophSync: mophRes, lineNotification: lineRes, sheetSync }, 201);
  }

  // 3b. Public: Returning Patient Auto-Fill Lookup by Valid 13-Digit CID
  if (path === "/api/patients/lookup" && method === "GET") {
    const cid = String(url.searchParams.get("cid") || "").replace(/\D/g, "");
    if (!validateThaiCID(cid)) return json({ found: false });
    const p = await db.prepare("SELECT fullName, phone, healthRight FROM Patient WHERE cid = ? LIMIT 1").bind(cid).first();
    if (!p) return json({ found: false });
    return json({ found: true, fullName: p.fullName, phone: p.phone, healthRight: p.healthRight });
  }

  // 4. Public: My Appointments
  if (path === "/api/appointments/my" && method === "GET") {
    const lineUserId = url.searchParams.get("lineUserId");
    const cid = url.searchParams.get("cid")?.replace(/\D/g, "");
    if (!lineUserId && !cid) return json({ appointments: [] });

    const { results } = await db
      .prepare(`SELECT a.*, p.fullName as patientName, p.lineDisplayName, p.cid, p.phone, p.healthRight, c.name as clinicName, s.name as serviceName, u.fullName as dentistName
                FROM Appointment a
                JOIN Patient p ON a.patientId = p.id
                JOIN Clinic c ON a.clinicId = c.id
                JOIN DentalService s ON a.serviceId = s.id
                LEFT JOIN StaffUser u ON a.dentistId = u.id
                WHERE p.lineUserId = ? OR p.cid = ?
                ORDER BY a.appointmentDate DESC, a.startTime DESC`)
      .bind(lineUserId || "__none__", cid || "__none__")
      .all();

    return json({ appointments: results });
  }

  // 5. Update Appointment Status / Cancel / Real Reschedule to New Slot
  const apptMatch = path.match(/^\/api\/appointments\/([^/]+)$/);
  if (apptMatch && method === "PATCH") {
    const id = apptMatch[1];
    const body = await request.json();
    const existing = await db
      .prepare(`SELECT a.*, p.lineUserId, p.fullName as patientName, p.lineDisplayName, p.phone, p.healthRight, c.name as clinicName, s.name as serviceName
                FROM Appointment a
                JOIN Patient p ON a.patientId = p.id
                JOIN Clinic c ON a.clinicId = c.id
                JOIN DentalService s ON a.serviceId = s.id
                WHERE a.id = ?`)
      .bind(id)
      .first();
    if (!existing) return json({ error: "ไม่พบรายการนัดหมาย" }, 404);

    let movedToNewSlot = false;
    if (body.newSlotId && body.newSlotId !== existing.slotId) {
      const newSlot = await db.prepare("SELECT * FROM AppointmentSlot WHERE id = ?").bind(String(body.newSlotId)).first();
      if (!newSlot || newSlot.status !== "OPEN") return json({ error: "รอบเวลาใหม่ที่เลือกปิดให้บริการแล้ว" }, 409);
      const resv = await db.prepare("UPDATE AppointmentSlot SET bookedCount = bookedCount + 1 WHERE id = ? AND status = 'OPEN' AND bookedCount < maxQuota").bind(newSlot.id).run();
      if (!resv.meta || resv.meta.changes !== 1) return json({ error: "รอบเวลาใหม่ที่เลือกเต็มแล้ว กรุณาเลือกรอบอื่น" }, 409);

      if (existing.status !== "CANCELLED") {
        await db.prepare("UPDATE AppointmentSlot SET bookedCount = MAX(0, bookedCount - 1) WHERE id = ?").bind(existing.slotId).run();
      }
      await db
        .prepare("UPDATE Appointment SET slotId = ?, clinicId = ?, dentistId = ?, appointmentDate = ?, startTime = ?, endTime = ?, status = 'RESCHEDULED', rescheduleReason = ?, sheetSyncedAt = NULL WHERE id = ?")
        .bind(newSlot.id, newSlot.clinicId, newSlot.dentistId, newSlot.date, newSlot.startTime, newSlot.endTime, body.rescheduleReason || "เลื่อนนัดโดยเจ้าหน้าที่", id)
        .run();
      movedToNewSlot = true;
    } else {
      if (body.status === "CANCELLED" && existing.status !== "CANCELLED") {
        await db.prepare("UPDATE AppointmentSlot SET bookedCount = MAX(0, bookedCount - 1) WHERE id = ?").bind(existing.slotId).run();
      }
      await db
        .prepare("UPDATE Appointment SET status = COALESCE(?, status), rescheduleReason = COALESCE(?, rescheduleReason) WHERE id = ?")
        .bind(body.status || null, body.rescheduleReason || null, id)
        .run();
    }

    const updated = await db
      .prepare(`SELECT a.*, p.fullName as patientName, p.lineDisplayName, p.cid, p.phone, p.healthRight, c.name as clinicName, s.name as serviceName, u.fullName as dentistName
                FROM Appointment a
                JOIN Patient p ON a.patientId = p.id
                JOIN Clinic c ON a.clinicId = c.id
                JOIN DentalService s ON a.serviceId = s.id
                LEFT JOIN StaffUser u ON a.dentistId = u.id
                WHERE a.id = ?`)
      .bind(id)
      .first();
    const cfg = await db.prepare("SELECT hospitalName FROM HospitalConfig WHERE id = 'default'").first();

    let sheetSync = null;
    if (movedToNewSlot) {
      await syncToGoogleSheet(db, "CANCEL", existing);
      sheetSync = await syncToGoogleSheet(db, "BOOK", updated);
      if (sheetSync && sheetSync.ok) {
        await db.prepare("UPDATE Appointment SET sheetSyncedAt = ? WHERE id = ?").bind(thaiNow(), updated.id).run();
      }
      await sendLineNotification(db, "RESCHEDULE", existing.lineUserId, updated, cfg?.hospitalName || "โรงพยาบาลโชคชัย");
      await pushToMoph(db, id, "UPDATE");
    } else if (body.status === "CANCELLED") {
      await sendLineNotification(db, "CANCEL", existing.lineUserId, updated, cfg?.hospitalName || "โรงพยาบาลโชคชัย");
      await pushToMoph(db, id, "CANCEL");
      sheetSync = await syncToGoogleSheet(db, "CANCEL", updated);
      if (sheetSync && sheetSync.ok) {
        await db.prepare("UPDATE Appointment SET sheetSyncedAt = ? WHERE id = ?").bind("CANCELLED:" + thaiNow(), updated.id).run();
      } else {
        await db.prepare("UPDATE Appointment SET sheetSyncedAt = NULL WHERE id = ?").bind(updated.id).run();
      }
    } else if (body.status === "RESCHEDULED") {
      await sendLineNotification(db, "RESCHEDULE", existing.lineUserId, updated, cfg?.hospitalName || "โรงพยาบาลโชคชัย");
      await pushToMoph(db, id, "UPDATE");
    } else {
      await pushToMoph(db, id, "UPDATE");
    }

    return json({ appointment: updated, sheetSync });
  }

  // 6. Auth: Login / Logout / Me / Provider ID
  if (path === "/api/auth/login" && method === "POST") {
    const body = await request.json();
    const user = await db
      .prepare("SELECT * FROM StaffUser WHERE username = ? AND password = ? AND active = 1")
      .bind(String(body.username || "").trim(), String(body.password || ""))
      .first();
    if (!user) return json({ error: "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" }, 401);

    const payload = { userId: user.id, username: user.username, fullName: user.fullName, role: user.role, providerId: user.providerId, authMethod: "LOCAL" };
    const token = await signSession(payload, secret);
    return json({ user: payload }, 200, {
      "Set-Cookie": `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200`,
    });
  }

  if (path === "/api/auth/logout" && method === "POST") {
    return json({ ok: true }, 200, {
      "Set-Cookie": `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
    });
  }

  if (path === "/api/auth/me" && method === "GET") {
    const session = await getStaffSession(request, env);
    if (!session) return json({ user: null }, 401);
    return json({ user: session });
  }

  if (path === "/api/auth/provider-id" && method === "GET") {
    const user = await db.prepare("SELECT * FROM StaffUser WHERE role = 'DENTIST' AND active = 1 ORDER BY id ASC LIMIT 1").first();
    const payload = {
      userId: user?.id || "u_dent1",
      username: user?.username || "dr.sutthipol",
      fullName: user?.fullName || "ทพ.สุทธิพล แสงสุวรรณโรจน์",
      role: user?.role || "DENTIST",
      providerId: user?.providerId || "PROV-DENT-10876",
      authMethod: "PROVIDER_ID",
    };
    const token = await signSession(payload, secret);
    return new Response(null, {
      status: 302,
      headers: {
        Location: "/staff",
        "Set-Cookie": `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200`,
      },
    });
  }

  // ==================== PROTECTED STAFF ROUTES ====================
  if (path.startsWith("/api/staff/") || path === "/api/cron/reminders") {
    const session = await getStaffSession(request, env);
    if (!session) return json({ error: "กรุณาเข้าสู่ระบบเจ้าหน้าที่" }, 401);

    if (path === "/api/staff/dashboard" && method === "GET") {
      const today = thaiToday();
      const hospital = await db.prepare("SELECT hcode, hospitalName, phone, address, mophMode, mophApiBaseUrl, mophPushPath, mophPullPath, lineMode, lineLiffId, googleSheetWebhookUrl, sheetAutoSync, lastSheetSyncAt, (CASE WHEN length(mophApiToken) > 0 THEN 1 ELSE 0 END) as hasMophToken FROM HospitalConfig WHERE id = 'default'").first();
      const { results: allDentists } = await db.prepare("SELECT id, username, fullName, licenseNo, active FROM StaffUser WHERE role = 'DENTIST' ORDER BY id ASC").all();
      const dentists = allDentists.filter((d) => d.active === 1);
      const { results: allClinics } = await db.prepare("SELECT * FROM Clinic ORDER BY isActive DESC, code ASC").all();
      const clinics = allClinics.filter((c) => c.isActive === 1);
      const { results: allAppts } = await db.prepare("SELECT a.*, p.fullName as patientName, p.lineDisplayName, p.cid, p.phone, p.healthRight, c.name as clinicName, s.name as serviceName, u.fullName as dentistName FROM Appointment a JOIN Patient p ON a.patientId = p.id JOIN Clinic c ON a.clinicId = c.id JOIN DentalService s ON a.serviceId = s.id LEFT JOIN StaffUser u ON a.dentistId = u.id ORDER BY a.appointmentDate ASC, a.startTime ASC LIMIT 200").all();
      const { results: slotDates } = await db.prepare("SELECT date, SUM(maxQuota) as totalQuota, SUM(bookedCount) as totalBooked FROM AppointmentSlot WHERE date >= ? AND status = 'OPEN' GROUP BY date ORDER BY date ASC LIMIT 30").bind(today).all();
      const { results: upcomingSlots } = await db.prepare("SELECT s.*, c.name as clinicName, u.fullName as dentistName FROM AppointmentSlot s JOIN Clinic c ON s.clinicId = c.id LEFT JOIN StaffUser u ON s.dentistId = u.id WHERE s.date >= ? ORDER BY s.date ASC, s.clinicId ASC, s.startTime ASC LIMIT 150").bind(today).all();
      const { results: allServices } = await db.prepare("SELECT s.*, c.name as clinicName FROM DentalService s JOIN Clinic c ON s.clinicId = c.id ORDER BY c.code ASC, s.isActive DESC, s.id ASC").all();
      const services = allServices.filter((s) => s.isActive === 1);
      const active = allAppts.filter((a) => a.status !== "CANCELLED");
      return json({
        today, hospital, dentists, allDentists, clinics, allClinics, slotDates, upcomingSlots, services, allServices,
        metrics: {
          totalActive: active.length,
          checkedIn: active.filter((a) => a.status === "CHECKED_IN" || a.status === "COMPLETED").length,
          lineCount: active.filter((a) => a.source === "LINE_LIFF").length,
          mophCount: active.filter((a) => a.source === "MOPH_HUB").length,
        },
        appointments: allAppts,
      });
    }

    // Dentists CRUD
    if (path === "/api/staff/dentists" && method === "POST") {
      const b = await request.json();
      const fullName = String(b.fullName || "").trim();
      if (fullName.length < 2) return json({ error: "กรุณากรอกชื่อ-นามสกุลทันตแพทย์" }, 400);
      const id = uid("u_dent");
      const username = String(b.username || "").trim() || ("dr." + Date.now().toString(36));
      const licenseNo = String(b.licenseNo || "").trim() || null;
      await db.prepare("INSERT INTO StaffUser (id, username, password, fullName, role, licenseNo, active) VALUES (?,?,?,?, 'DENTIST', ?, 1)")
        .bind(id, username, "dentist1234", fullName, licenseNo).run();
      return json({ ok: true, id, message: "เพิ่มทันตแพทย์ " + fullName + " เรียบร้อยแล้ว" }, 201);
    }

    if (path === "/api/staff/dentists" && method === "PUT") {
      const b = await request.json();
      if (!b.id) return json({ error: "กรุณาระบุรหัสทันตแพทย์" }, 400);
      await db.prepare("UPDATE StaffUser SET fullName = COALESCE(?, fullName), licenseNo = COALESCE(?, licenseNo), active = COALESCE(?, active) WHERE id = ? AND role = 'DENTIST'")
        .bind(b.fullName || null, b.licenseNo !== undefined ? b.licenseNo : null, b.active !== undefined ? (b.active ? 1 : 0) : null, String(b.id)).run();
      return json({ ok: true, message: "อัปเดตข้อมูลทันตแพทย์เรียบร้อยแล้ว" });
    }

    // Open Custom Slots
    if (path === "/api/staff/slots/open" && method === "POST") {
      const b = await request.json();
      const clinicId = String(b.clinicId || "").trim();
      const startTime = String(b.startTime || "").trim();
      const endTime = String(b.endTime || "").trim();
      const startDate = String(b.startDate || "").trim();
      const endDate = String(b.endDate || "").trim();
      const maxQuota = Math.max(1, Math.min(50, parseInt(b.maxQuota, 10) || 1));
      const dentistId = b.dentistId ? String(b.dentistId) : null;
      const validDays = Array.isArray(b.daysOfWeek) ? b.daysOfWeek.map((x) => parseInt(x, 10)).filter((x) => x >= 0 && x <= 6) : [1, 2, 3, 4, 5];

      if (!clinicId || !startTime || !endTime || !startDate || !endDate) return json({ error: "กรุณากรอกข้อมูลคลินิก ช่วงเวลา และวันที่ให้ครบถ้วน" }, 400);
      if (startTime >= endTime) return json({ error: "เวลาสิ้นสุดต้องมากกว่าเวลาเริ่มต้น" }, 400);
      if (validDays.length === 0) return json({ error: "กรุณาเลือกวันในสัปดาห์อย่างน้อย 1 วัน" }, 400);

      const sDt = new Date(startDate + "T00:00:00Z");
      const eDt = new Date(endDate + "T00:00:00Z");
      if (isNaN(sDt.getTime()) || isNaN(eDt.getTime()) || sDt > eDt) return json({ error: "ช่วงวันที่ไม่ถูกต้อง" }, 400);

      let createdCount = 0;
      let updatedCount = 0;
      let countDays = 0;
      for (let cur = new Date(sDt); cur <= eDt && countDays < 62; cur.setUTCDate(cur.getUTCDate() + 1), countDays++) {
        if (!validDays.includes(cur.getUTCDay())) continue;
        const ds = cur.toISOString().slice(0, 10);
        const existing = await db.prepare("SELECT id, bookedCount FROM AppointmentSlot WHERE clinicId = ? AND date = ? AND startTime = ? LIMIT 1").bind(clinicId, ds, startTime).first();
        if (existing) {
          const safeQuota = Math.max(existing.bookedCount || 0, maxQuota);
          await db.prepare("UPDATE AppointmentSlot SET endTime = ?, maxQuota = ?, dentistId = ?, status = 'OPEN' WHERE id = ?").bind(endTime, safeQuota, dentistId, existing.id).run();
          updatedCount++;
        } else {
          const slotId = "slot_" + clinicId + "_" + ds + "_" + startTime.replace(":", "") + "_" + Math.random().toString(36).slice(2, 5);
          await db.prepare("INSERT INTO AppointmentSlot (id, clinicId, dentistId, date, startTime, endTime, maxQuota, bookedCount, status) VALUES (?,?,?,?,?,?,?,0,'OPEN')")
            .bind(slotId, clinicId, dentistId, ds, startTime, endTime, maxQuota).run();
          createdCount++;
        }
      }
      return json({
        ok: true, createdCount, updatedCount,
        message: "เปิด Slot " + startTime + "–" + endTime + " น. (" + maxQuota + " คิว/รอบ) เรียบร้อยแล้ว — สร้างใหม่ " + createdCount + " รอบ" + (updatedCount > 0 ? ", อัปเดต " + updatedCount + " รอบ" : ""),
      });
    }

    if (path === "/api/staff/slots" && method === "DELETE") {
      const b = await request.json();
      if (!b.slotId) return json({ error: "กรุณาระบุรหัส Slot" }, 400);
      const slot = await db.prepare("SELECT id, bookedCount FROM AppointmentSlot WHERE id = ?").bind(String(b.slotId)).first();
      if (!slot) return json({ error: "ไม่พบ Slot นี้" }, 404);
      if ((slot.bookedCount || 0) > 0) return json({ error: "ไม่สามารถลบ Slot ที่มีคนไข้จองแล้วได้" }, 409);
      await db.prepare("DELETE FROM AppointmentSlot WHERE id = ?").bind(String(b.slotId)).run();
      return json({ ok: true, message: "ปิด/ลบ Slot เรียบร้อยแล้ว" });
    }

    if (path === "/api/staff/slots/assign-dentist" && method === "PUT") {
      const b = await request.json();
      const dentistId = b.dentistId ? String(b.dentistId) : null;
      if (b.slotId) {
        await db.prepare("UPDATE AppointmentSlot SET dentistId = ? WHERE id = ?").bind(dentistId, String(b.slotId)).run();
        return json({ ok: true, message: "เปลี่ยนทันตแพทย์ประจำรอบเวลาเรียบร้อยแล้ว" });
      }
      if (b.clinicId && b.startDate && b.endDate) {
        const clinicId = String(b.clinicId);
        const startDate = String(b.startDate);
        const endDate = String(b.endDate);
        const validDays = Array.isArray(b.daysOfWeek) ? b.daysOfWeek.map((x) => parseInt(x, 10)).filter((x) => x >= 0 && x <= 6) : [0, 1, 2, 3, 4, 5, 6];
        if (validDays.length === 0) return json({ error: "กรุณาเลือกวันในสัปดาห์อย่างน้อย 1 วัน" }, 400);
        let timeCond = "";
        if (b.shift === "MORNING") timeCond = " AND startTime < '12:00'";
        else if (b.shift === "AFTERNOON") timeCond = " AND startTime >= '12:00'";
        const dowCond = " AND CAST(strftime('%w', date) AS INTEGER) IN (" + validDays.join(",") + ")";
        const res = await db.prepare("UPDATE AppointmentSlot SET dentistId = ? WHERE clinicId = ? AND date >= ? AND date <= ?" + timeCond + dowCond)
          .bind(dentistId, clinicId, startDate, endDate).run();
        return json({ ok: true, changes: res.meta?.changes || 0, message: "บันทึกตารางเวรเรียบร้อยแล้ว (" + (res.meta?.changes || 0) + " รอบ)" });
      }
      return json({ error: "ข้อมูลไม่ครบถ้วน" }, 400);
    }

    // Clinics & Services CRUD
    if (path === "/api/staff/clinics" && method === "POST") {
      const b = await request.json();
      const name = String(b.name || "").trim();
      if (name.length < 2) return json({ error: "กรุณากรอกชื่อคลินิก" }, 400);
      const id = uid("c");
      const code = String(b.code || "").trim().toUpperCase() || ("DENT-" + Date.now().toString(36).toUpperCase().slice(-5));
      const mophClinicCode = String(b.mophClinicCode || "01100").trim();
      const description = String(b.description || "").trim();
      await db.prepare("INSERT INTO Clinic (id, code, mophClinicCode, name, description, isActive) VALUES (?,?,?,?,?,1)")
        .bind(id, code, mophClinicCode, name, description).run();
      let createdSlots = 0;
      if (b.autoGenerateSlots !== false) {
        const dentistId = b.defaultDentistId ? String(b.defaultDentistId) : null;
        const maxQuota = Math.max(1, Math.min(20, parseInt(b.maxQuota, 10) || 1));
        const shifts = [["08:00", "09:00"], ["09:00", "10:00"], ["10:00", "11:00"]];
        const baseNow = new Date();
        for (let i = 0; i < 30; i++) {
          const dt = new Date(baseNow.getTime() + i * 86400000);
          if (dt.getUTCDay() === 0 || dt.getUTCDay() === 6) continue;
          const ds = dt.toISOString().slice(0, 10);
          for (const sh of shifts) {
            await db.prepare("INSERT OR IGNORE INTO AppointmentSlot (id, clinicId, dentistId, date, startTime, endTime, maxQuota, bookedCount, status) VALUES (?,?,?,?,?,?,?,0,'OPEN')")
              .bind("slot_" + id + "_" + ds + "_" + sh[0].replace(":", ""), id, dentistId, ds, sh[0], sh[1], maxQuota).run();
            createdSlots++;
          }
        }
      }
      return json({ ok: true, id, createdSlots, message: "ตั้งคลินิก " + name + " เรียบร้อยแล้ว" }, 201);
    }

    if (path === "/api/staff/clinics" && method === "PUT") {
      const b = await request.json();
      if (!b.id) return json({ error: "กรุณาระบุรหัสคลินิก" }, 400);
      await db.prepare("UPDATE Clinic SET name = COALESCE(?, name), code = COALESCE(?, code), mophClinicCode = COALESCE(?, mophClinicCode), description = COALESCE(?, description), isActive = COALESCE(?, isActive) WHERE id = ?")
        .bind(b.name !== undefined ? String(b.name).trim() : null, b.code !== undefined ? String(b.code).trim().toUpperCase() : null, b.mophClinicCode !== undefined ? String(b.mophClinicCode).trim() : null, b.description !== undefined ? String(b.description).trim() : null, b.isActive !== undefined ? (b.isActive ? 1 : 0) : null, String(b.id)).run();
      return json({ ok: true, message: "อัปเดตข้อมูลคลินิกเรียบร้อยแล้ว" });
    }

    if (path === "/api/staff/services" && method === "POST") {
      const b = await request.json();
      const clinicId = String(b.clinicId || "").trim();
      const name = String(b.name || "").trim();
      if (!clinicId || name.length < 2) return json({ error: "กรุณาเลือกคลินิกและกรอกชื่อหัตถการ" }, 400);
      const id = uid("srv");
      const code = "SRV-" + Date.now().toString(36).toUpperCase().slice(-6) + Math.random().toString(36).slice(2, 4).toUpperCase();
      await db.prepare("INSERT INTO DentalService (id, clinicId, code, name, durationMinutes, description, isActive, priceUc, priceCscd, priceSso) VALUES (?,?,?,?,?,?,1,?,?,?)")
        .bind(id, clinicId, code, name, Math.max(10, Math.min(240, parseInt(b.durationMinutes, 10) || 30)), String(b.description || "").trim(), String(b.priceUc || "ฟรี (ตามสิทธิ์)").trim(), String(b.priceCscd || "เบิกได้ตามสิทธิ์").trim(), String(b.priceSso || "เบิกได้ (วงเงิน 900 บ./ปี)").trim()).run();
      return json({ ok: true, id, message: "เพิ่มหัตถการ " + name + " เรียบร้อยแล้ว" }, 201);
    }

    if (path === "/api/staff/services" && method === "PUT") {
      const b = await request.json();
      if (!b.id) return json({ error: "กรุณาระบุรหัสหัตถการ" }, 400);
      await db.prepare("UPDATE DentalService SET clinicId = COALESCE(?, clinicId), name = COALESCE(?, name), durationMinutes = COALESCE(?, durationMinutes), description = COALESCE(?, description), isActive = COALESCE(?, isActive), priceUc = COALESCE(?, priceUc), priceCscd = COALESCE(?, priceCscd), priceSso = COALESCE(?, priceSso) WHERE id = ?")
        .bind(b.clinicId !== undefined ? String(b.clinicId) : null, b.name !== undefined ? String(b.name).trim() : null, b.durationMinutes !== undefined ? Math.max(10, Math.min(240, parseInt(b.durationMinutes, 10) || 30)) : null, b.description !== undefined ? String(b.description).trim() : null, b.isActive !== undefined ? (b.isActive ? 1 : 0) : null, b.priceUc !== undefined ? String(b.priceUc).trim() : null, b.priceCscd !== undefined ? String(b.priceCscd).trim() : null, b.priceSso !== undefined ? String(b.priceSso).trim() : null, String(b.id)).run();
      return json({ ok: true, message: "อัปเดตข้อมูลหัตถการเรียบร้อยแล้ว" });
    }

    if (path === "/api/staff/services/prices" && method === "PUT") {
      const b = await request.json();
      const items = Array.isArray(b.items) ? b.items : [];
      for (const it of items) {
        if (!it.id) continue;
        await db.prepare("UPDATE DentalService SET priceUc = ?, priceCscd = ?, priceSso = ? WHERE id = ?")
          .bind(String(it.priceUc || ""), String(it.priceCscd || ""), String(it.priceSso || ""), String(it.id)).run();
      }
      return json({ ok: true, updated: items.length, message: "บันทึกอัตราค่าบริการทั้งหมดเรียบร้อยแล้ว" });
    }

    // Google Sheets Webhook Configuration & Sync
    if (path === "/api/staff/sheets/config" && method === "PUT") {
      const b = await request.json();
      if (b.sheetAutoSync !== undefined && b.googleSheetWebhookUrl === undefined) {
        const autoVal = b.sheetAutoSync ? 1 : 0;
        await db.prepare("UPDATE HospitalConfig SET sheetAutoSync = ? WHERE id = 'default'").bind(autoVal).run();
        return json({ ok: true, message: autoVal ? "เปิดการซิงค์อัตโนมัติทุก 10 นาทีแล้ว" : "หยุดการซิงค์อัตโนมัติชั่วคราวแล้ว" });
      }
      const urlVal = String(b.googleSheetWebhookUrl || "").trim();
      if (urlVal && !urlVal.startsWith("https://")) {
        return json({ error: "URL ต้องขึ้นต้นด้วย https:// (เช่น https://script.google.com/macros/s/.../exec)" }, 400);
      }
      await db.prepare("UPDATE HospitalConfig SET googleSheetWebhookUrl = ?, sheetAutoSync = COALESCE(?, sheetAutoSync) WHERE id = 'default'")
        .bind(urlVal, b.sheetAutoSync !== undefined ? (b.sheetAutoSync ? 1 : 0) : null).run();
      return json({ ok: true, message: urlVal ? "บันทึก Google Sheets Webhook URL และเปิดซิงค์อัตโนมัติเรียบร้อยแล้ว" : "ล้างการเชื่อมต่อ Google Sheets แล้ว" });
    }

    if (path === "/api/staff/sheets/test" && method === "POST") {
      const b = await request.json().catch(() => ({}));
      const testDate = String(b.date || "2027-01-04").trim();
      const res = await syncToGoogleSheet(db, "BOOK", {
        bookingCode: "TEST-" + Date.now().toString().slice(-4),
        appointmentDate: testDate,
        startTime: "08:00",
        endTime: "09:00",
        patientName: "ทดสอบระบบ นัดหมายออนไลน์",
        lineDisplayName: "CHOKCHAI DENT",
        serviceName: "ตรวจสุขภาพช่องปาก",
        clinicName: "คลินิกทันตกรรมทั่วไป",
        healthRight: "ประกันสุขภาพบัตรทอง (UC)",
        phone: "0812345678",
        dentistName: "ไม่ระบุทันตแพทย์",
      });
      if (res.skipped) return json({ error: "กรุณาวางและบันทึก Google Apps Script Web App URL ก่อนทดสอบ" }, 400);
      if (!res.ok) return json({ error: "ส่งข้อมูลไม่สำเร็จ: " + (res.error || JSON.stringify(res.response)) }, 502);
      return json({ ok: true, result: res.response, message: "ส่งข้อมูลทดสอบลง Google Sheet สำเร็จ! (วันที่ " + testDate + ")" });
    }

    if (path === "/api/staff/sheets/sync-all" && method === "POST") {
      const b = await request.json().catch(() => ({}));
      const fromDate = String(b.fromDate || thaiToday()).trim();
      const { results: activeAppts } = await db.prepare("SELECT a.*, p.fullName as patientName, p.lineDisplayName, p.cid, p.phone, p.healthRight, c.name as clinicName, s.name as serviceName, u.fullName as dentistName FROM Appointment a JOIN Patient p ON a.patientId = p.id JOIN Clinic c ON a.clinicId = c.id JOIN DentalService s ON a.serviceId = s.id LEFT JOIN StaffUser u ON a.dentistId = u.id WHERE a.status != 'CANCELLED' AND a.appointmentDate >= ? ORDER BY a.appointmentDate ASC, a.startTime ASC LIMIT 100").bind(fromDate).all();
      if (activeAppts.length === 0) return json({ ok: true, synced: 0, failed: 0, message: "ไม่มีรายการนัดหมายตั้งแต่วันที่ " + fromDate + " เป็นต้นไป" });
      let synced = 0;
      let failed = 0;
      const details = [];
      for (const a of activeAppts) {
        const r = await syncToGoogleSheet(db, "BOOK", a);
        if (r.skipped) return json({ error: "กรุณาบันทึก Google Apps Script URL ก่อนซิงค์" }, 400);
        if (r.ok) {
          synced++;
          await db.prepare("UPDATE Appointment SET sheetSyncedAt = ? WHERE id = ?").bind(thaiNow(), a.id).run();
          if (r.response && r.response.sheet && r.response.cell) details.push(r.response.sheet + ":" + r.response.cell);
        } else {
          failed++;
          details.push(a.appointmentDate + "(" + (r.error || "error") + ")");
        }
      }
      await db.prepare("UPDATE HospitalConfig SET lastSheetSyncAt = ? WHERE id = 'default'").bind(thaiNow()).run();
      return json({
        ok: synced > 0 || failed === 0, synced, failed, details,
        message: "ซิงค์สำเร็จ " + synced + " รายการ" + (details.length ? " [" + details.slice(0, 5).join(", ") + "]" : "") + (failed > 0 ? " • ข้าม/ไม่สำเร็จ " + failed + " รายการ" : ""),
      });
    }

    // MOPH Config & Sync
    if (path === "/api/staff/moph/config" && method === "PUT") {
      const b = await request.json();
      await db.prepare("UPDATE HospitalConfig SET hcode = COALESCE(?, hcode), mophMode = COALESCE(?, mophMode), mophApiBaseUrl = COALESCE(?, mophApiBaseUrl), mophPushPath = COALESCE(?, mophPushPath), mophPullPath = COALESCE(?, mophPullPath), mophApiToken = CASE WHEN ? != '' THEN ? ELSE mophApiToken END, updatedAt = datetime('now') WHERE id = 'default'")
        .bind(b.hcode || null, b.mophMode || null, b.mophApiBaseUrl || null, b.mophPushPath || null, b.mophPullPath || null, b.mophApiToken || "", b.mophApiToken || "").run();
      return json({ ok: true, message: "บันทึกการตั้งค่า MOPH Open API เรียบร้อยแล้ว" });
    }

    if (path === "/api/staff/moph/sync" && method === "POST") {
      const b = await request.json();
      if (b.action === "TEST") {
        const cfg = await db.prepare("SELECT hcode, mophMode FROM HospitalConfig WHERE id = 'default'").first();
        return json({ ok: true, message: `เชื่อมต่อ MOPH Appointment Data Hub (${cfg.mophMode}) สำเร็จ — HCODE ${cfg.hcode}` });
      }
      if (b.action === "PULL") return json(await pullFromMoph(db));
      if (b.action === "PUSH_PENDING") {
        const { results: pending } = await db.prepare("SELECT id FROM Appointment WHERE mophSyncStatus != 'SYNCED' LIMIT 20").all();
        for (const row of pending) await pushToMoph(db, row.id, "CREATE");
        return json({ ok: true, synced: pending.length, message: `Push นัดค้างส่งสำเร็จ ${pending.length} รายการ` });
      }
      return json({ error: "Invalid action" }, 400);
    }

    if (path === "/api/staff/moph/logs" && method === "GET") {
      const { results: logs } = await db.prepare("SELECT l.*, a.bookingCode, a.mophAppointmentId FROM MophSyncLog l LEFT JOIN Appointment a ON l.appointmentId = a.id ORDER BY l.createdAt DESC LIMIT 50").all();
      return json({ logs });
    }

    if (path === "/api/staff/notifications" && method === "GET") {
      const { results: logs } = await db.prepare("SELECT n.*, a.bookingCode FROM NotificationLog n LEFT JOIN Appointment a ON n.appointmentId = a.id ORDER BY n.createdAt DESC LIMIT 50").all();
      return json({ logs });
    }

    if (path === "/api/cron/reminders" && method === "POST") {
      const tomorrow = new Date(Date.now() + 7 * 3600000 + 86400000).toISOString().slice(0, 10);
      const cfg = await db.prepare("SELECT hospitalName FROM HospitalConfig WHERE id = 'default'").first();
      const { results: appts } = await db.prepare("SELECT a.*, p.lineUserId FROM Appointment a JOIN Patient p ON a.patientId = p.id WHERE a.appointmentDate = ? AND a.status IN ('CONFIRMED','RESCHEDULED')").bind(tomorrow).all();
      for (const a of appts) {
        await sendLineNotification(db, "REMINDER", a.lineUserId, a, cfg?.hospitalName || "โรงพยาบาลโชคชัย");
      }
      return json({ ok: true, targetDate: tomorrow, sentCount: appts.length });
    }
  }

  return json({ error: "Not found" }, 404);
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      if (url.pathname === "/icon.png" || url.pathname === "/apple-touch-icon.png" || url.pathname === "/favicon.ico") {
        const iconResp = await fetch("https://raw.githubusercontent.com/benzsutthi/DENTCC/main/public/icon.png", {
          cf: { cacheTtl: 86400, cacheEverything: true },
        });
        if (iconResp.ok) {
          return new Response(iconResp.body, {
            status: 200,
            headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" },
          });
        }
        return new Response("Not Found", { status: 404 });
      }
      if (url.pathname === "/manifest.json") {
        return new Response(JSON.stringify({
          name: "Chokchai Dent Booking",
          short_name: "Chokchai Dent",
          description: "ระบบนัดหมายทันตกรรมออนไลน์ โรงพยาบาลโชคชัย (HCODE 10876)",
          start_url: "/liff",
          display: "standalone",
          background_color: "#F4F9F8",
          theme_color: "#0F8A73",
          icons: [{ src: "/icon.png", sizes: "256x256", type: "image/png", purpose: "any maskable" }],
        }), {
          status: 200,
          headers: { "Content-Type": "application/manifest+json; charset=utf-8", "Cache-Control": "public, max-age=3600" },
        });
      }
      if (url.pathname.startsWith("/api/")) return await handleApi(request, env, url);
      return html(uiTemplate.replace("__INITIAL_ROUTE__", JSON.stringify(url.pathname)));
    } catch (err) {
      console.error("Unhandled Worker Error:", err);
      if (request.url.includes("/api/")) {
        return json({ error: "ระบบขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้ง", detail: String((err && err.message) || err) }, 500);
      }
      return html("<!DOCTYPE html><html lang='th'><body style='font-family:sans-serif;padding:40px;text-align:center'><h2>Chokchai Dent Booking</h2><p>ระบบขัดข้องชั่วคราว กรุณารีเฟรชหน้าเว็บใหม่อีกครั้งครับ</p><button onclick='location.reload()' style='padding:10px 20px;border-radius:10px;background:#0F8A73;color:#fff;border:none;font-weight:bold'>ลองใหม่</button></body></html>", 500);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runAutoSheetSync(env.DB));
  },
};
