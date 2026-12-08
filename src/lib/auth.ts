import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export type StaffRole = "ADMIN" | "DENTIST" | "STAFF";

export interface StaffSessionPayload {
  userId: string;
  username: string;
  fullName: string;
  role: StaffRole;
  providerId?: string | null;
  authMethod: "LOCAL" | "PROVIDER_ID";
}

const SESSION_COOKIE_NAME = "dentcc_session";

function getJwtSecret(): Uint8Array {
  const secret =
    process.env.JWT_SECRET ||
    "dentcc-dev-secret-change-in-production-min-32-chars";
  return new TextEncoder().encode(secret);
}

export async function createStaffSessionToken(
  payload: StaffSessionPayload
): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(getJwtSecret());
}

export async function verifyStaffSessionToken(
  token: string
): Promise<StaffSessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    return {
      userId: String(payload.userId),
      username: String(payload.username),
      fullName: String(payload.fullName),
      role: payload.role as StaffRole,
      providerId: payload.providerId ? String(payload.providerId) : null,
      authMethod: (payload.authMethod as "LOCAL" | "PROVIDER_ID") || "LOCAL",
    };
  } catch {
    return null;
  }
}

export async function getStaffSession(): Promise<StaffSessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifyStaffSessionToken(token);
}

export async function setStaffSessionCookie(
  payload: StaffSessionPayload
): Promise<void> {
  const token = await createStaffSessionToken(payload);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12, // 12 hours
  });
}

export async function clearStaffSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function requireStaffAuth(
  allowedRoles?: StaffRole[]
): Promise<
  | { session: StaffSessionPayload; errorResponse: null }
  | { session: null; errorResponse: NextResponse }
> {
  const session = await getStaffSession();
  if (!session) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: "กรุณาเข้าสู่ระบบเจ้าหน้าที่ก่อนดำเนินการ" },
        { status: 401 }
      ),
    };
  }
  if (allowedRoles && !allowedRoles.includes(session.role)) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: "คุณไม่มีสิทธิ์เข้าถึงส่วนนี้" },
        { status: 403 }
      ),
    };
  }
  return { session, errorResponse: null };
}
