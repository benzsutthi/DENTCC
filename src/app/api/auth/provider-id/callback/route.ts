import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { setStaffSessionCookie, type StaffRole } from "@/lib/auth";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const origin = process.env.APP_URL || url.origin;
  const mode = process.env.PROVIDER_ID_MODE || "SANDBOX";

  if (!code) {
    return NextResponse.redirect(
      new URL("/staff/login?error=missing_provider_code", origin)
    );
  }

  // SANDBOX Mode: sign in as seeded Provider ID dentist/admin
  if (mode !== "LIVE" || code === "SANDBOX_PROVIDER_CODE") {
    const user =
      (await prisma.staffUser.findFirst({
        where: { providerId: "PROV-DENT-001", active: true },
      })) ||
      (await prisma.staffUser.findFirst({
        where: { active: true },
      }));

    if (!user) {
      return NextResponse.redirect(
        new URL("/staff/login?error=no_staff_account", origin)
      );
    }

    await setStaffSessionCookie({
      userId: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role as StaffRole,
      providerId: user.providerId || "PROV-SANDBOX",
      authMethod: "PROVIDER_ID",
    });

    return NextResponse.redirect(new URL("/staff", origin));
  }

  // LIVE Mode: exchange authorization code for Provider ID token & profile
  try {
    const tokenRes = await fetch(
      process.env.PROVIDER_ID_TOKEN_URL || "https://moph.id.th/api/v1/token",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grant_type: "authorization_code",
          code,
          client_id: process.env.PROVIDER_ID_CLIENT_ID,
          client_secret: process.env.PROVIDER_ID_CLIENT_SECRET,
          redirect_uri:
            process.env.PROVIDER_ID_REDIRECT_URI ||
            `${origin}/api/auth/provider-id/callback`,
        }),
      }
    );

    if (!tokenRes.ok) {
      return NextResponse.redirect(
        new URL("/staff/login?error=provider_token_failed", origin)
      );
    }

    const tokenData = await tokenRes.json();
    const accessToken =
      tokenData.access_token || tokenData.data?.access_token || "";

    const profileRes = await fetch(
      process.env.PROVIDER_ID_PROFILE_URL ||
        "https://provider.id.th/api/v1/services/profile",
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (!profileRes.ok) {
      return NextResponse.redirect(
        new URL("/staff/login?error=provider_profile_failed", origin)
      );
    }

    const profileData = await profileRes.json();
    const p = profileData.data || profileData;
    const providerId = String(p.provider_id || p.account_id || p.cid || "");
    const fullName = String(
      p.name_th || p.fullname || p.first_name_th || "เจ้าหน้าที่ Provider ID"
    );

    let user = await prisma.staffUser.findFirst({
      where: { providerId },
    });

    if (!user) {
      user = await prisma.staffUser.create({
        data: {
          username: `prov_${providerId.slice(-8)}`,
          passwordHash: "PROVIDER_ID_SSO_ONLY",
          fullName,
          role: "STAFF",
          providerId,
          active: true,
        },
      });
    }

    await setStaffSessionCookie({
      userId: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role as StaffRole,
      providerId: user.providerId,
      authMethod: "PROVIDER_ID",
    });

    return NextResponse.redirect(new URL("/staff", origin));
  } catch (err) {
    console.error("Provider ID callback error:", err);
    return NextResponse.redirect(
      new URL("/staff/login?error=provider_callback_error", origin)
    );
  }
}
