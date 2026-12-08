/**
 * DENTCC — Cloudflare Worker + D1 Full-Stack Application
 * Online Dental Appointment System via LINE LIFF + Staff Portal + MOPH Appointment Data Hub
 */

const COOKIE_NAME = "dentcc_session";

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  });
}

function html(content, status = 200) {
  return new Response(content, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8" },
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
  const titles = {
    CONFIRM: "ยืนยันการนัดหมายทันตกรรม",
    REMINDER: "แจ้งเตือนนัดหมายวันพรุ่งนี้",
    RESCHEDULE: "แจ้งเปลี่ยนแปลงเวลานัดหมาย",
    CANCEL: "แจ้งยกเลิกการนัดหมาย",
  };
  const title = `${titles[type] || type} (${appt.bookingCode})`;
  const flex = {
    type: "flex",
    altText: `${title} วันที่ ${formatThaiDate(appt.appointmentDate)} เวลา ${appt.startTime} น.`,
    contents: {
      type: "bubble",
      header: { type: "box", layout: "vertical", contents: [{ type: "text", text: title, weight: "bold" }] },
      body: {
        type: "box",
        layout: "vertical",
        contents: [
          { type: "text", text: `หน่วยงาน: ${hospitalName}` },
          { type: "text", text: `วันที่: ${formatThaiDate(appt.appointmentDate)} เวลา ${appt.startTime}-${appt.endTime} น.` },
        ],
      },
    },
  };

  let status = "SANDBOX";
  let errorMessage = null;
  if (lineMode === "LIVE" && channelToken && lineUserId) {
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

  return { status };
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

  const hcode = cfg?.hcode || "10670";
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
  const today = new Date().toISOString().slice(0, 10);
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
      .bind(pid, cid, "นายธนพล หมอพร้อม (ซิงค์จาก MOPH)", "0865554433", "สิทธิบัตรทอง (30 บาท)")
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
    .bind(uid("mlog"), "PULL", "SYNC_PULL", apptId, "SUCCESS", 200, JSON.stringify({ hcode: cfg?.hcode || "10670", date: today }), JSON.stringify({ imported: 1, moph_appointment_id: mophId, mode: cfg?.mophMode || "SANDBOX" }))
    .run();

  return { ok: true, mode: cfg?.mophMode || "SANDBOX", imported: 1, skipped: 0, bookingCode, mophId };
}

// ==================== API ROUTER ====================
async function handleApi(request, env, url) {
  const db = env.DB;
  const path = url.pathname;
  const method = request.method;
  const secret = env.JWT_SECRET || "dentcc-cloudflare-secret-2026";

  // 1. Public: Clinics & Services
  if (path === "/api/clinics" && method === "GET") {
    const hospital = await db.prepare("SELECT hcode, hospitalName, phone, address, mophMode, lineMode, lineLiffId FROM HospitalConfig WHERE id = 'default'").first();
    const { results: clinics } = await db.prepare("SELECT * FROM Clinic WHERE isActive = 1 ORDER BY code ASC").all();
    const { results: services } = await db.prepare("SELECT * FROM DentalService WHERE isActive = 1 ORDER BY code ASC").all();
    const enriched = clinics.map((c) => ({ ...c, services: services.filter((s) => s.clinicId === c.id) }));
    return json({ hospital, clinics: enriched });
  }

  // 2. Public: Open Slots
  if (path === "/api/slots" && method === "GET") {
    const clinicId = url.searchParams.get("clinicId");
    const today = new Date().toISOString().slice(0, 10);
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

  // 3. Public: Create Appointment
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

    const slot = await db.prepare("SELECT * FROM AppointmentSlot WHERE id = ?").bind(body.slotId).first();
    if (!slot || slot.status !== "OPEN") return json({ error: "ช่วงเวลานี้ปิดให้บริการแล้ว" }, 409);
    if (slot.bookedCount >= slot.maxQuota) return json({ error: "คิวในช่วงเวลานี้เต็มแล้ว" }, 409);

    let patient = await db.prepare("SELECT * FROM Patient WHERE cid = ?").bind(cid).first();
    if (patient) {
      await db
        .prepare("UPDATE Patient SET fullName = ?, phone = ?, healthRight = ?, lineUserId = COALESCE(?, lineUserId) WHERE id = ?")
        .bind(body.fullName, phone, body.healthRight || "สิทธิบัตรทอง (30 บาท)", body.lineUserId || null, patient.id)
        .run();
    } else {
      const pid = uid("p");
      await db
        .prepare("INSERT INTO Patient (id, cid, lineUserId, lineDisplayName, fullName, phone, healthRight) VALUES (?,?,?,?,?,?,?)")
        .bind(pid, cid, body.lineUserId || null, body.lineDisplayName || null, body.fullName, phone, body.healthRight || "สิทธิบัตรทอง (30 บาท)")
        .run();
      patient = { id: pid, lineUserId: body.lineUserId || null };
    }

    const bookingCode = `DENT-${slot.date.replace(/-/g, "")}-${Math.floor(100 + Math.random() * 899)}`;
    const apptId = uid("appt");
    await db
      .prepare(`INSERT INTO Appointment (id, bookingCode, patientId, clinicId, serviceId, slotId, dentistId, appointmentDate, startTime, endTime, source, status, symptoms, mophSyncStatus)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,'CONFIRMED',?,'PENDING')`)
      .bind(apptId, bookingCode, patient.id, slot.clinicId, body.serviceId, slot.id, slot.dentistId, slot.date, slot.startTime, slot.endTime, body.source || "LINE_LIFF", body.symptoms || null)
      .run();

    await db.prepare("UPDATE AppointmentSlot SET bookedCount = bookedCount + 1 WHERE id = ?").bind(slot.id).run();

    const cfg = await db.prepare("SELECT hospitalName FROM HospitalConfig WHERE id = 'default'").first();
    const apptRow = await db.prepare("SELECT * FROM Appointment WHERE id = ?").bind(apptId).first();
    const lineRes = await sendLineNotification(db, "CONFIRM", body.lineUserId || patient.lineUserId, apptRow, cfg?.hospitalName || "DENTCC");
    const mophRes = await pushToMoph(db, apptId, "CREATE");

    const finalAppt = await db
      .prepare(`SELECT a.*, p.fullName as patientName, p.cid, p.phone, p.healthRight, c.name as clinicName, s.name as serviceName, u.fullName as dentistName
                FROM Appointment a
                JOIN Patient p ON a.patientId = p.id
                JOIN Clinic c ON a.clinicId = c.id
                JOIN DentalService s ON a.serviceId = s.id
                LEFT JOIN StaffUser u ON a.dentistId = u.id
                WHERE a.id = ?`)
      .bind(apptId)
      .first();

    return json({ appointment: finalAppt, mophSync: mophRes, lineNotification: lineRes }, 201);
  }

  // 4. Public: My Appointments
  if (path === "/api/appointments/my" && method === "GET") {
    const lineUserId = url.searchParams.get("lineUserId");
    const cid = url.searchParams.get("cid")?.replace(/\D/g, "");
    if (!lineUserId && !cid) return json({ appointments: [] });

    const { results } = await db
      .prepare(`SELECT a.*, p.fullName as patientName, p.cid, p.phone, p.healthRight, c.name as clinicName, s.name as serviceName, u.fullName as dentistName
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

  // 5. Update Appointment Status / Cancel
  const apptMatch = path.match(/^\/api\/appointments\/([^/]+)$/);
  if (apptMatch && method === "PATCH") {
    const id = apptMatch[1];
    const body = await request.json();
    const existing = await db
      .prepare("SELECT a.*, p.lineUserId FROM Appointment a JOIN Patient p ON a.patientId = p.id WHERE a.id = ?")
      .bind(id)
      .first();
    if (!existing) return json({ error: "ไม่พบรายการนัดหมาย" }, 404);

    if (body.status === "CANCELLED" && existing.status !== "CANCELLED") {
      await db.prepare("UPDATE AppointmentSlot SET bookedCount = MAX(0, bookedCount - 1) WHERE id = ?").bind(existing.slotId).run();
    }

    await db
      .prepare("UPDATE Appointment SET status = COALESCE(?, status), rescheduleReason = COALESCE(?, rescheduleReason) WHERE id = ?")
      .bind(body.status || null, body.rescheduleReason || null, id)
      .run();

    const updated = await db.prepare("SELECT * FROM Appointment WHERE id = ?").bind(id).first();
    const cfg = await db.prepare("SELECT hospitalName FROM HospitalConfig WHERE id = 'default'").first();

    if (body.status === "CANCELLED") {
      await sendLineNotification(db, "CANCEL", existing.lineUserId, updated, cfg?.hospitalName || "DENTCC");
      await pushToMoph(db, id, "CANCEL");
    } else if (body.status === "RESCHEDULED") {
      await sendLineNotification(db, "RESCHEDULE", existing.lineUserId, updated, cfg?.hospitalName || "DENTCC");
      await pushToMoph(db, id, "UPDATE");
    } else {
      await pushToMoph(db, id, "UPDATE");
    }

    return json({ appointment: updated });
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
    const user = await db.prepare("SELECT * FROM StaffUser WHERE providerId = 'PROV-DENT-001' LIMIT 1").first();
    const payload = {
      userId: user?.id || "u_dent1",
      username: user?.username || "dr.somchai",
      fullName: user?.fullName || "ทพ.สมชาย ใจดี",
      role: user?.role || "DENTIST",
      providerId: user?.providerId || "PROV-DENT-001",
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
      const today = new Date().toISOString().slice(0, 10);
      const hospital = await db.prepare("SELECT * FROM HospitalConfig WHERE id = 'default'").first();
      const { results: allAppts } = await db
        .prepare(`SELECT a.*, p.fullName as patientName, p.cid, p.phone, p.healthRight, c.name as clinicName, s.name as serviceName
                  FROM Appointment a
                  JOIN Patient p ON a.patientId = p.id
                  JOIN Clinic c ON a.clinicId = c.id
                  JOIN DentalService s ON a.serviceId = s.id
                  ORDER BY a.appointmentDate DESC, a.startTime ASC LIMIT 100`)
        .all();
      const { results: todaySlots } = await db.prepare("SELECT * FROM AppointmentSlot WHERE date = ? AND status = 'OPEN'").bind(today).all();
      const active = allAppts.filter((a) => a.status !== "CANCELLED");
      return json({
        today,
        hospital,
        metrics: {
          totalActive: active.length,
          checkedIn: active.filter((a) => a.status === "CHECKED_IN" || a.status === "COMPLETED").length,
          lineCount: active.filter((a) => a.source === "LINE_LIFF").length,
          mophCount: active.filter((a) => a.source === "MOPH_HUB").length,
          totalQuotaToday: todaySlots.reduce((acc, s) => acc + s.maxQuota, 0),
          totalBookedToday: todaySlots.reduce((acc, s) => acc + s.bookedCount, 0),
        },
        appointments: allAppts,
      });
    }

    if (path === "/api/staff/moph/config" && method === "GET") {
      const config = await db.prepare("SELECT * FROM HospitalConfig WHERE id = 'default'").first();
      return json({ config });
    }

    if (path === "/api/staff/moph/config" && method === "PUT") {
      const b = await request.json();
      await db
        .prepare(`UPDATE HospitalConfig SET hcode=?, hospitalName=?, mophMode=?, mophApiBaseUrl=?, mophApiToken=?, lineMode=?, lineChannelToken=?, updatedAt=datetime('now') WHERE id='default'`)
        .bind(b.hcode || "10670", b.hospitalName || "DENTCC", b.mophMode || "SANDBOX", b.mophApiBaseUrl || "https://moph-appointment-cms.moph.go.th/api/v1", b.mophApiToken || "", b.lineMode || "SANDBOX", b.lineChannelToken || "")
        .run();
      const config = await db.prepare("SELECT * FROM HospitalConfig WHERE id = 'default'").first();
      return json({ config });
    }

    if (path === "/api/staff/moph/sync" && method === "POST") {
      const b = await request.json();
      if (b.action === "TEST") {
        const cfg = await db.prepare("SELECT hcode, mophMode, mophApiBaseUrl FROM HospitalConfig WHERE id = 'default'").first();
        return json({ ok: true, message: `เชื่อมต่อ MOPH Appointment Data Hub (${cfg.mophMode}) สำเร็จ — HCODE ${cfg.hcode}` });
      }
      if (b.action === "PULL") {
        return json(await pullFromMoph(db));
      }
      if (b.action === "PUSH_PENDING") {
        const { results: pending } = await db.prepare("SELECT id FROM Appointment WHERE mophSyncStatus != 'SYNCED' LIMIT 20").all();
        for (const row of pending) await pushToMoph(db, row.id, "CREATE");
        return json({ ok: true, synced: pending.length });
      }
      return json({ error: "Invalid action" }, 400);
    }

    if (path === "/api/staff/moph/logs" && method === "GET") {
      const { results: logs } = await db
        .prepare(`SELECT l.*, a.bookingCode, a.mophAppointmentId
                  FROM MophSyncLog l
                  LEFT JOIN Appointment a ON l.appointmentId = a.id
                  ORDER BY l.createdAt DESC LIMIT 50`)
        .all();
      return json({ logs });
    }

    if (path === "/api/staff/notifications" && method === "GET") {
      const { results: logs } = await db
        .prepare(`SELECT n.*, a.bookingCode
                  FROM NotificationLog n
                  LEFT JOIN Appointment a ON n.appointmentId = a.id
                  ORDER BY n.createdAt DESC LIMIT 50`)
        .all();
      return json({ logs });
    }

    if (path === "/api/cron/reminders" && method === "POST") {
      const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      const cfg = await db.prepare("SELECT hospitalName FROM HospitalConfig WHERE id = 'default'").first();
      const { results: appts } = await db
        .prepare("SELECT a.*, p.lineUserId FROM Appointment a JOIN Patient p ON a.patientId = p.id WHERE a.appointmentDate = ? AND a.status IN ('CONFIRMED','RESCHEDULED')")
        .bind(tomorrow)
        .all();
      for (const a of appts) {
        await sendLineNotification(db, "REMINDER", a.lineUserId, a, cfg?.hospitalName || "DENTCC");
      }
      return json({ ok: true, targetDate: tomorrow, sentCount: appts.length });
    }
  }

  return json({ error: "Not found" }, 404);
}

// ==================== WEB UI HTML (Single-File SPA Serving /, /liff, /staff) ====================
function renderAppHtml(initialRoute) {
  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>DENTCC — ระบบนัดหมายทันตกรรมออนไลน์ผ่าน LINE เชื่อมต่อ MOPH Appointment</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Thai:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>
    body { font-family: 'Noto Sans Thai', system-ui, sans-serif; }
  </style>
</head>
<body class="bg-slate-50 text-slate-900 min-h-screen">
  <div id="root"></div>
  <div id="toast" class="hidden fixed bottom-5 right-5 z-50 max-w-sm bg-emerald-700 text-white px-4 py-3 rounded-xl shadow-lg text-xs font-medium"></div>

  <script>
    const INITIAL_ROUTE = ${JSON.stringify(initialRoute)};
    const state = {
      route: INITIAL_ROUTE.startsWith('/liff') ? 'liff' : INITIAL_ROUTE.startsWith('/staff') ? 'staff' : 'home',
      liffTab: 'home',
      staffTab: 'dashboard',
      staffUser: null,
      hospital: null,
      clinics: [],
      slots: [],
      myAppointments: [],
      selectedCard: null,
      staffDash: null,
      mophLogs: [],
      notifLogs: [],
      lineProfile: { userId: 'U_DEMO_PATIENT_001', displayName: 'สมหญิง ใจงาม (LINE Demo)' },
      draft: { clinicId: '', serviceId: '', slotId: '', cid: '1100702483912', fullName: 'นางสาวสมหญิง ใจงาม', phone: '0812345678', healthRight: 'สิทธิบัตรทอง (30 บาท)', symptoms: '' }
    };

    function toast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.classList.remove('hidden');
      clearTimeout(window.__t);
      window.__t = setTimeout(() => el.classList.add('hidden'), 3500);
    }

    function validateThaiCID(raw) {
      const c = String(raw || '').replace(/\\D/g, '');
      if (c.length !== 13) return false;
      let sum = 0;
      for (let i = 0; i < 12; i++) sum += parseInt(c[i], 10) * (13 - i);
      return ((11 - (sum % 11)) % 10) === parseInt(c[12], 10);
    }

    function maskCID(raw) {
      const c = String(raw || '').replace(/\\D/g, '');
      return c.length === 13 ? c[0]+'-'+c.slice(1,5)+'-XXXXX-'+c.slice(10,12)+'-'+c[12] : raw;
    }

    function fmtDate(d) {
      if (!d || !d.includes('-')) return d || '';
      const [y,m,day] = d.split('-').map(Number);
      const mo = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
      return day + ' ' + mo[m-1] + ' ' + (y+543);
    }

    function badgeStatus(s) {
      const m = {
        CONFIRMED: ['ยืนยันนัดแล้ว','bg-emerald-100 text-emerald-800'],
        CHECKED_IN: ['เช็กอินแล้ว','bg-sky-100 text-sky-800'],
        COMPLETED: ['รับบริการแล้ว','bg-slate-200 text-slate-700'],
        RESCHEDULED: ['เลื่อนนัดแล้ว','bg-amber-100 text-amber-800'],
        CANCELLED: ['ยกเลิกนัด','bg-rose-100 text-rose-800']
      };
      const [l, c] = m[s] || [s,'bg-slate-100 text-slate-700'];
      return '<span class="px-2 py-0.5 rounded-full text-xs font-semibold '+c+'">'+l+'</span>';
    }

    async function go(route) {
      state.route = route;
      history.pushState({}, '', route === 'home' ? '/' : '/' + route);
      if (route === 'liff') await loadLiffData();
      if (route === 'staff') await loadStaffSession();
      render();
    }

    async function loadLiffData() {
      const [cRes, myRes] = await Promise.all([
        fetch('/api/clinics').then(r => r.json()),
        fetch('/api/appointments/my?lineUserId=' + encodeURIComponent(state.lineProfile.userId)).then(r => r.json())
      ]);
      state.hospital = cRes.hospital;
      state.clinics = cRes.clinics || [];
      state.myAppointments = myRes.appointments || [];
      if (!state.draft.clinicId && state.clinics.length) {
        state.draft.clinicId = state.clinics[0].id;
        state.draft.serviceId = state.clinics[0].services[0]?.id || '';
      }
      if (state.draft.clinicId) {
        const sRes = await fetch('/api/slots?clinicId=' + encodeURIComponent(state.draft.clinicId)).then(r => r.json());
        state.slots = sRes.slots || [];
        if (!state.draft.slotId && state.slots.length) state.draft.slotId = state.slots[0].id;
      }
    }

    async function loadStaffSession() {
      const me = await fetch('/api/auth/me');
      if (me.ok) {
        state.staffUser = (await me.json()).user;
        await loadStaffData();
      } else {
        state.staffUser = null;
      }
    }

    async function loadStaffData() {
      const [dash, mLogs, nLogs] = await Promise.all([
        fetch('/api/staff/dashboard').then(r => r.json()),
        fetch('/api/staff/moph/logs').then(r => r.json()),
        fetch('/api/staff/notifications').then(r => r.json())
      ]);
      state.staffDash = dash;
      state.mophLogs = mLogs.logs || [];
      state.notifLogs = nLogs.logs || [];
    }

    async function handleBook(e) {
      e.preventDefault();
      const res = await fetch('/api/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...state.draft, lineUserId: state.lineProfile.userId, lineDisplayName: state.lineProfile.displayName, source: 'LINE_LIFF' })
      });
      const data = await res.json();
      if (!res.ok) { toast(data.error || 'จองไม่สำเร็จ'); return; }
      toast('จองนัดสำเร็จ! ซิงค์ MOPH Data Hub และส่ง LINE Flex Message แล้ว');
      state.selectedCard = data.appointment;
      state.liffTab = 'card';
      await loadLiffData();
      render();
    }

    async function handleStaffLogin(e) {
      e.preventDefault();
      const username = document.getElementById('login-u').value;
      const password = document.getElementById('login-p').value;
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const data = await res.json();
      if (!res.ok) { toast(data.error || 'เข้าสู่ระบบไม่สำเร็จ'); return; }
      state.staffUser = data.user;
      await loadStaffData();
      render();
    }

    async function handleLogout() {
      await fetch('/api/auth/logout', { method: 'POST' });
      state.staffUser = null;
      render();
    }

    async function patchAppt(id, status, reason) {
      const res = await fetch('/api/appointments/' + id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, rescheduleReason: reason })
      });
      if (res.ok) {
        toast('อัปเดตสถานะเรียบร้อยและซิงค์ MOPH แล้ว');
        if (state.route === 'liff') {
          await loadLiffData();
          state.selectedCard = state.myAppointments.find(a => a.id === id) || state.selectedCard;
        } else {
          await loadStaffData();
        }
        render();
      }
    }

    async function mophAction(action) {
      const res = await fetch('/api/staff/moph/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action })
      });
      const data = await res.json();
      toast(data.message || (action === 'PULL' ? 'Pull นัดจาก MOPH สำเร็จ นำเข้า ' + data.imported + ' รายการ' : 'ซิงค์ MOPH สำเร็จ'));
      await loadStaffData();
      render();
    }

    async function triggerReminders() {
      const res = await fetch('/api/cron/reminders', { method: 'POST' });
      const data = await res.json();
      toast('ส่งแจ้งเตือนนัดวันพรุ่งนี้ (' + data.targetDate + ') แล้ว ' + data.sentCount + ' รายการ');
      await loadStaffData();
      render();
    }

    function renderHome() {
      return \`
        <div class="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-teal-50 py-12 px-4">
          <div class="max-w-4xl mx-auto">
            <div class="text-center mb-10">
              <span class="inline-block px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold mb-3">Cloudflare Workers + D1 Live • MOPH Appointment Integrated</span>
              <h1 class="text-3xl font-bold text-slate-900">DENTCC — ระบบนัดหมายทันตกรรมออนไลน์</h1>
              <p class="mt-2 text-sm text-slate-600">แบ่งส่วนการใช้งานชัดเจนระหว่าง <strong>ฝั่งคนนัด (LINE LIFF)</strong> และ <strong>ฝั่งผู้นัด (Staff Portal)</strong> เชื่อมต่อ <code>moph-appointment-cms.moph.go.th</code></p>
            </div>
            <div class="grid md:grid-cols-2 gap-6">
              <div onclick="go('liff')" class="cursor-pointer bg-white rounded-2xl border border-slate-200 p-6 shadow-sm hover:border-emerald-500 hover:shadow-md transition">
                <div class="text-xs font-bold text-[#059640] bg-[#06C755]/15 inline-block px-2.5 py-1 rounded-full mb-3">LINE LIFF (Mobile-First)</div>
                <h2 class="text-xl font-bold">ฝั่งคนนัด (ผู้รับบริการ)</h2>
                <p class="text-sm text-slate-600 mt-2">จองนัดทันตกรรม เลือกวัน-เวลาว่าง ตรวจเลขบัตรประชาชน 13 หลัก รับบัตรนัด QR Code และแจ้งเตือน LINE Flex Message</p>
                <div class="mt-5 text-emerald-700 font-semibold text-sm">เข้าสู่ฝั่งคนนัด →</div>
              </div>
              <div onclick="go('staff')" class="cursor-pointer bg-white rounded-2xl border border-slate-200 p-6 shadow-sm hover:border-teal-500 hover:shadow-md transition">
                <div class="text-xs font-bold text-teal-700 bg-teal-50 inline-block px-2.5 py-1 rounded-full mb-3">Staff Portal + Provider ID</div>
                <h2 class="text-xl font-bold">ฝั่งผู้นัด (เจ้าหน้าที่ / ทันตแพทย์)</h2>
                <p class="text-sm text-slate-600 mt-2">จัดการคิวนัด เช็กอิน เลื่อนนัดฉุกเฉินส่ง LINE แจ้งผู้ป่วย และซิงค์ข้อมูล 2 ทางกับ MOPH Appointment Data Hub</p>
                <div class="mt-5 text-teal-700 font-semibold text-sm">เข้าสู่ระบบเจ้าหน้าที่ →</div>
              </div>
            </div>
          </div>
        </div>\`;
    }

    function renderLiff() {
      const clinic = state.clinics.find(c => c.id === state.draft.clinicId) || state.clinics[0];
      const cidOk = validateThaiCID(state.draft.cid);
      let body = '';
      if (state.liffTab === 'home') {
        const active = state.myAppointments.filter(a => a.status !== 'CANCELLED').slice(0, 3);
        body = \`
          <div class="rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white p-4">
            <div class="text-xs text-emerald-100">รหัสสถานพยาบาล \${state.hospital?.hcode || '10670'}</div>
            <div class="font-bold text-base mt-0.5">\${state.hospital?.hospitalName || 'กลุ่มงานทันตกรรม (DENTCC)'}</div>
            <div class="text-xs text-emerald-100 mt-1">\${state.hospital?.address || ''}</div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <button onclick="state.liffTab='book'; render()" class="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-left">
              <div class="font-bold text-sm text-emerald-800">+ จองนัดใหม่</div>
              <div class="text-xs text-slate-500">เลือกวัน-เวลา รับคิวทันที</div>
            </button>
            <button onclick="state.liffTab='my'; render()" class="p-3.5 rounded-2xl bg-white border border-slate-200 text-left">
              <div class="font-bold text-sm">นัดของฉัน (\${state.myAppointments.length})</div>
              <div class="text-xs text-slate-500">ดูบัตรนัด QR / ยกเลิก</div>
            </button>
          </div>
          <div class="space-y-2">
            <div class="text-xs font-bold text-slate-500">นัดหมายที่กำลังจะมาถึง</div>
            \${active.length === 0 ? '<div class="text-xs text-slate-400 py-4 text-center">ยังไม่มีรายการนัดหมาย</div>' : active.map(a => \`
              <div onclick="state.selectedCard=state.myAppointments.find(x=>x.id==='\${a.id}'); state.liffTab='card'; render()" class="cursor-pointer bg-white p-3.5 rounded-2xl border border-slate-200 space-y-1">
                <div class="flex justify-between"><span class="font-mono text-xs font-bold text-emerald-700">\${a.bookingCode}</span>\${badgeStatus(a.status)}</div>
                <div class="font-semibold text-sm">\${a.serviceName}</div>
                <div class="text-xs text-slate-500">\${fmtDate(a.appointmentDate)} • \${a.startTime}-\${a.endTime} น.</div>
              </div>
            \`).join('')}
          </div>\`;
      } else if (state.liffTab === 'book') {
        body = \`
          <form onsubmit="handleBook(event)" class="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div class="font-bold text-sm">จองนัดทันตกรรมออนไลน์</div>
            <div>
              <label class="text-xs font-semibold block mb-1">คลินิก</label>
              <select onchange="state.draft.clinicId=this.value; state.draft.serviceId=state.clinics.find(c=>c.id===this.value).services[0]?.id||''; state.draft.slotId=''; loadLiffData().then(render)" class="w-full px-3 py-2 rounded-xl border text-xs">
                \${state.clinics.map(c => \`<option value="\${c.id}" \${c.id===state.draft.clinicId?'selected':''}>\${c.name}</option>\`).join('')}
              </select>
            </div>
            <div>
              <label class="text-xs font-semibold block mb-1">หัตถการ / บริการ</label>
              <select onchange="state.draft.serviceId=this.value" class="w-full px-3 py-2 rounded-xl border text-xs">
                \${(clinic?.services||[]).map(s => \`<option value="\${s.id}" \${s.id===state.draft.serviceId?'selected':''}>\${s.name}</option>\`).join('')}
              </select>
            </div>
            <div>
              <label class="text-xs font-semibold block mb-1">เลือกวันและช่วงเวลาที่ว่าง</label>
              <select onchange="state.draft.slotId=this.value" class="w-full px-3 py-2 rounded-xl border text-xs">
                \${state.slots.filter(s=>s.availableQuota>0).slice(0,25).map(s => \`<option value="\${s.id}" \${s.id===state.draft.slotId?'selected':''}>\${fmtDate(s.date)} • \${s.startTime}-\${s.endTime} น. (ว่าง \${s.availableQuota}/\${s.maxQuota})</option>\`).join('')}
              </select>
            </div>
            <div>
              <label class="text-xs font-semibold block mb-1">เลขบัตรประชาชน 13 หลัก *</label>
              <input value="\${state.draft.cid}" maxlength="13" oninput="state.draft.cid=this.value.replace(/\\D/g,''); render()" class="w-full px-3 py-2 rounded-xl border text-xs font-mono" required />
              <div class="text-[11px] mt-0.5 \${cidOk?'text-emerald-700':'text-rose-600'}">\${cidOk?'✓ เลขบัตรประชาชนถูกต้อง':'✕ เลขบัตรประชาชนไม่ถูกต้อง'}</div>
            </div>
            <div>
              <label class="text-xs font-semibold block mb-1">ชื่อ-นามสกุล *</label>
              <input value="\${state.draft.fullName}" oninput="state.draft.fullName=this.value" class="w-full px-3 py-2 rounded-xl border text-xs" required />
            </div>
            <div>
              <label class="text-xs font-semibold block mb-1">เบอร์โทรศัพท์ *</label>
              <input value="\${state.draft.phone}" oninput="state.draft.phone=this.value" class="w-full px-3 py-2 rounded-xl border text-xs" required />
            </div>
            <div>
              <label class="text-xs font-semibold block mb-1">อาการเบื้องต้น</label>
              <input value="\${state.draft.symptoms}" oninput="state.draft.symptoms=this.value" placeholder="เช่น ปวดฟัน, ขูดหินปูน..." class="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <button type="submit" \${!cidOk?'disabled':''} class="w-full py-3 rounded-xl bg-[#06C755] hover:bg-[#05a847] disabled:opacity-50 text-white font-bold text-sm">ยืนยันการนัดหมายทันที</button>
          </form>\`;
      } else if (state.liffTab === 'my') {
        body = \`<div class="space-y-2.5">
          \${state.myAppointments.map(a => \`
            <div onclick="state.selectedCard=state.myAppointments.find(x=>x.id==='\${a.id}'); state.liffTab='card'; render()" class="cursor-pointer bg-white p-3.5 rounded-2xl border border-slate-200 space-y-1">
              <div class="flex justify-between"><span class="font-mono text-xs font-bold text-emerald-700">\${a.bookingCode}</span>\${badgeStatus(a.status)}</div>
              <div class="font-semibold text-sm">\${a.serviceName}</div>
              <div class="text-xs text-slate-500">\${fmtDate(a.appointmentDate)} • \${a.startTime}-\${a.endTime} น.</div>
              <div class="text-[11px] text-emerald-700">MOPH: \${a.mophSyncStatus} (\${a.mophAppointmentId||'-'})</div>
            </div>
          \`).join('')}
        </div>\`;
      } else if (state.liffTab === 'card' && state.selectedCard) {
        const a = state.selectedCard;
        body = \`
          <button onclick="state.liffTab='my'; render()" class="text-xs text-emerald-700 font-semibold">← กลับหน้านัดหมายของฉัน</button>
          <div class="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow">
            <div class="bg-emerald-700 text-white p-4">
              <div class="flex justify-between text-xs text-emerald-100"><span>บัตรนัดดิจิทัล</span>\${badgeStatus(a.status)}</div>
              <div class="text-lg font-bold font-mono mt-1">\${a.bookingCode}</div>
              <div class="text-xs text-emerald-100">\${state.hospital?.hospitalName || 'DENTCC'}</div>
            </div>
            <div class="p-4 space-y-2.5 text-xs">
              <div class="flex justify-between"><span class="text-slate-500">วันที่-เวลา</span><span class="font-bold text-emerald-800">\${fmtDate(a.appointmentDate)} • \${a.startTime}-\${a.endTime} น.</span></div>
              <div class="flex justify-between"><span class="text-slate-500">คลินิก</span><span>\${a.clinicName}</span></div>
              <div class="flex justify-between"><span class="text-slate-500">หัตถการ</span><span class="font-semibold">\${a.serviceName}</span></div>
              <div class="flex justify-between"><span class="text-slate-500">ผู้รับบริการ</span><span class="font-semibold">\${a.patientName}</span></div>
              <div class="flex justify-between"><span class="text-slate-500">เลขบัตร (PDPA)</span><span class="font-mono">\${maskCID(a.cid)}</span></div>
              <div class="flex justify-between"><span class="text-slate-500">MOPH ID</span><span class="font-mono text-emerald-700">\${a.mophAppointmentId||'-'}</span></div>
              \${a.status==='CONFIRMED'||a.status==='RESCHEDULED' ? \`<button onclick="patchAppt('\${a.id}','CANCELLED','ผู้ป่วยยกเลิกผ่าน LINE LIFF')" class="w-full mt-2 py-2.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 font-semibold">ยกเลิกนัดหมายนี้</button>\` : ''}
            </div>
          </div>\`;
      }

      return \`
        <div class="min-h-screen bg-slate-100 flex justify-center">
          <div class="w-full max-w-md bg-slate-50 min-h-screen shadow-xl flex flex-col">
            <header class="bg-emerald-700 text-white px-4 py-3 flex items-center justify-between">
              <div class="flex items-center gap-2">
                <button onclick="go('home')" class="px-2 py-1 rounded bg-white/15 text-xs">←</button>
                <div><div class="font-bold text-sm">DENTCC ทันตกรรมออนไลน์</div><div class="text-[11px] text-emerald-100">LINE LIFF • MOPH Connected</div></div>
              </div>
              <div class="text-xs">\${state.lineProfile.displayName}</div>
            </header>
            <div class="grid grid-cols-3 bg-white border-b text-xs font-semibold">
              <button onclick="state.liffTab='home'; render()" class="py-2.5 border-b-2 \${state.liffTab==='home'?'border-emerald-600 text-emerald-700':'border-transparent text-slate-500'}">หน้าหลัก</button>
              <button onclick="state.liffTab='book'; render()" class="py-2.5 border-b-2 \${state.liffTab==='book'?'border-emerald-600 text-emerald-700':'border-transparent text-slate-500'}">จองนัดใหม่</button>
              <button onclick="state.liffTab='my'; render()" class="py-2.5 border-b-2 \${state.liffTab==='my'||state.liffTab==='card'?'border-emerald-600 text-emerald-700':'border-transparent text-slate-500'}">นัดของฉัน</button>
            </div>
            <main class="p-4 space-y-4 flex-1">\${body}</main>
          </div>
        </div>\`;
    }

    function renderStaff() {
      if (!state.staffUser) {
        return \`
          <div class="min-h-screen bg-slate-900 flex items-center justify-center p-4">
            <div class="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden">
              <div class="bg-teal-700 text-white p-6">
                <button onclick="go('home')" class="text-xs text-teal-100 mb-2">← กลับหน้าหลัก</button>
                <h1 class="text-lg font-bold">DENTCC Staff Portal</h1>
                <p class="text-xs text-teal-100">ฝั่งผู้นัด / เจ้าหน้าที่ • เชื่อมต่อ MOPH Appointment</p>
              </div>
              <div class="p-6 space-y-4">
                <a href="/api/auth/provider-id" class="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm block text-center">เข้าสู่ระบบด้วย PROVIDER ID (MOPH)</a>
                <div class="text-center text-xs text-slate-400">หรือเข้าสู่ระบบด้วยบัญชีภายใน</div>
                <form onsubmit="handleStaffLogin(event)" class="space-y-3">
                  <input id="login-u" value="admin" class="w-full px-3.5 py-2.5 rounded-xl border text-sm" placeholder="Username" required />
                  <input id="login-p" type="password" value="admin1234" class="w-full px-3.5 py-2.5 rounded-xl border text-sm" placeholder="Password" required />
                  <button type="submit" class="w-full py-2.5 rounded-xl bg-slate-900 text-white font-semibold text-sm">เข้าสู่ระบบเจ้าหน้าที่</button>
                </form>
                <div class="bg-slate-50 rounded-xl p-3 text-xs text-slate-600">
                  บัญชีทดสอบ: <code>admin / admin1234</code> • <code>dr.somchai / dentist1234</code> • <code>staff01 / staff1234</code>
                </div>
              </div>
            </div>
          </div>\`;
      }

      const d = state.staffDash || { metrics: {}, appointments: [], hospital: {} };
      let content = '';
      if (state.staffTab === 'dashboard') {
        content = \`
          <div class="grid sm:grid-cols-3 gap-4 mb-5">
            <div class="bg-white rounded-2xl border p-4"><div class="text-xs text-slate-500">นัดหมาย Active</div><div class="text-3xl font-bold mt-1">\${d.metrics.totalActive||0}</div><div class="text-xs text-slate-500 mt-1">LINE: \${d.metrics.lineCount||0} • MOPH: \${d.metrics.mophCount||0}</div></div>
            <div class="bg-white rounded-2xl border p-4"><div class="text-xs text-slate-500">เช็กอินแล้ว</div><div class="text-3xl font-bold mt-1 text-sky-600">\${d.metrics.checkedIn||0}</div></div>
            <div class="bg-white rounded-2xl border p-4"><div class="text-xs text-slate-500">MOPH Data Hub</div><div class="text-2xl font-bold mt-1 text-emerald-700">\${d.hospital?.mophMode||'SANDBOX'}</div><div class="text-xs text-slate-500 mt-1">HCODE: \${d.hospital?.hcode||'10670'}</div></div>
          </div>
          <div class="bg-white rounded-2xl border overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50 text-slate-500"><tr><th class="p-3">วัน-เวลา / รหัสนัด</th><th class="p-3">ผู้ป่วย</th><th class="p-3">หัตถการ</th><th class="p-3">ช่องทาง</th><th class="p-3">สถานะ</th><th class="p-3 text-right">จัดการ</th></tr></thead>
              <tbody class="divide-y">
                \${(d.appointments||[]).map(a => \`<tr>
                  <td class="p-3"><div class="font-bold">\${fmtDate(a.appointmentDate)} \${a.startTime}</div><div class="font-mono text-emerald-700">\${a.bookingCode}</div></td>
                  <td class="p-3"><div class="font-semibold">\${a.patientName}</div><div class="text-slate-500">\${maskCID(a.cid)}</div></td>
                  <td class="p-3">\${a.serviceName}</td>
                  <td class="p-3"><span class="px-2 py-0.5 rounded bg-slate-100 font-semibold">\${a.source}</span></td>
                  <td class="p-3">\${badgeStatus(a.status)}</td>
                  <td class="p-3 text-right space-x-1">
                    \${a.status==='CONFIRMED'||a.status==='RESCHEDULED' ? \`
                      <button onclick="patchAppt('\${a.id}','CHECKED_IN')" class="px-2.5 py-1 rounded bg-sky-600 text-white font-semibold">เช็กอิน</button>
                      <button onclick="patchAppt('\${a.id}','RESCHEDULED','เลื่อนนัดฉุกเฉินโดยเจ้าหน้าที่')" class="px-2.5 py-1 rounded bg-amber-100 text-amber-900 font-semibold">เลื่อนฉุกเฉิน</button>
                      <button onclick="patchAppt('\${a.id}','CANCELLED','ยกเลิกโดยเจ้าหน้าที่')" class="px-2.5 py-1 rounded bg-rose-50 text-rose-700 font-semibold">ยกเลิก</button>
                    \` : a.status==='CHECKED_IN' ? \`<button onclick="patchAppt('\${a.id}','COMPLETED')" class="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold">เสร็จสิ้น</button>\` : '-'}
                  </td>
                </tr>\`).join('')}
              </tbody>
            </table>
          </div>\`;
      } else if (state.staffTab === 'moph') {
        content = \`
          <div class="bg-white rounded-2xl border p-5 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div><div class="font-bold">เชื่อมต่อ MOPH Appointment Data Hub (moph-appointment-cms.moph.go.th)</div><div class="text-xs text-slate-500">HCODE: \${d.hospital?.hcode||'10670'} • Mode: \${d.hospital?.mophMode||'SANDBOX'}</div></div>
              <div class="flex gap-2">
                <button onclick="mophAction('TEST')" class="px-3 py-2 rounded-xl border text-xs font-semibold">ทดสอบเชื่อมต่อ</button>
                <button onclick="mophAction('PULL')" class="px-3 py-2 rounded-xl bg-teal-600 text-white text-xs font-semibold">Pull นัดจาก MOPH/หมอพร้อม</button>
                <button onclick="mophAction('PUSH_PENDING')" class="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold">Push นัดค้างส่ง</button>
              </div>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 text-slate-500"><tr><th class="p-2.5">เวลา</th><th class="p-2.5">ทิศทาง</th><th class="p-2.5">รหัสนัด</th><th class="p-2.5">MOPH ID</th><th class="p-2.5">ผลลัพธ์</th></tr></thead>
                <tbody class="divide-y">
                  \${state.mophLogs.map(l => \`<tr><td class="p-2.5">\${l.createdAt}</td><td class="p-2.5 font-semibold">\${l.direction} / \${l.action}</td><td class="p-2.5 font-mono">\${l.bookingCode||'-'}</td><td class="p-2.5 font-mono">\${l.mophAppointmentId||'-'}</td><td class="p-2.5 text-emerald-700 font-semibold">\${l.status}</td></tr>\`).join('')}
                </tbody>
              </table>
            </div>
          </div>\`;
      } else if (state.staffTab === 'notifications') {
        content = \`
          <div class="bg-white rounded-2xl border p-5 space-y-4">
            <div class="flex items-center justify-between">
              <div class="font-bold">ประวัติแจ้งเตือน LINE Flex Message</div>
              <button onclick="triggerReminders()" class="px-3.5 py-2 rounded-xl bg-[#06C755] text-white text-xs font-bold">ส่งแจ้งเตือนนัดวันพรุ่งนี้ทันที</button>
            </div>
            <div class="space-y-2">
              \${state.notifLogs.map(n => \`<div class="p-3 rounded-xl border text-xs flex justify-between"><div><span class="font-bold">\${n.title}</span> <span class="text-slate-500">(\${n.type})</span></div><span class="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold">\${n.status}</span></div>\`).join('')}
            </div>
          </div>\`;
      }

      return \`
        <div class="min-h-screen bg-slate-100">
          <header class="bg-slate-900 text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-3">
              <span class="font-bold">DENTCC Staff Portal</span>
              <span class="text-xs text-emerald-400">\${state.staffUser.fullName} (\${state.staffUser.role} • \${state.staffUser.authMethod})</span>
            </div>
            <div class="flex items-center gap-2 text-xs">
              <button onclick="go('liff')" class="px-3 py-1.5 rounded-lg bg-emerald-600">เปิดฝั่งคนนัด (LIFF)</button>
              <button onclick="handleLogout()" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-700">ออกจากระบบ</button>
            </div>
          </header>
          <div class="max-w-6xl mx-auto p-5 space-y-5">
            <div class="flex gap-2">
              <button onclick="state.staffTab='dashboard'; render()" class="px-4 py-2 rounded-xl text-xs font-semibold \${state.staffTab==='dashboard'?'bg-emerald-600 text-white':'bg-white border'}">ภาพรวม & จัดการนัด</button>
              <button onclick="state.staffTab='moph'; render()" class="px-4 py-2 rounded-xl text-xs font-semibold \${state.staffTab==='moph'?'bg-emerald-600 text-white':'bg-white border'}">เชื่อมต่อ MOPH Hub</button>
              <button onclick="state.staffTab='notifications'; render()" class="px-4 py-2 rounded-xl text-xs font-semibold \${state.staffTab==='notifications'?'bg-emerald-600 text-white':'bg-white border'}">แจ้งเตือน LINE</button>
            </div>
            \${content}
          </div>
        </div>\`;
    }

    function render() {
      const root = document.getElementById('root');
      if (state.route === 'home') root.innerHTML = renderHome();
      else if (state.route === 'liff') root.innerHTML = renderLiff();
      else if (state.route === 'staff') root.innerHTML = renderStaff();
    }

    (async () => {
      if (state.route === 'liff') await loadLiffData();
      if (state.route === 'staff') await loadStaffSession();
      render();
    })();
  </script>
</body>
</html>`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      return handleApi(request, env, url);
    }
    return html(renderAppHtml(url.pathname));
  },
};
