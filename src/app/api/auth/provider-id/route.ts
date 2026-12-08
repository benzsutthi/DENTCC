import { NextResponse } from "next/server";

/**
 * Initiates MOPH Provider ID OAuth2 login.
 * In SANDBOX mode, redirects directly to the local callback with a simulated code.
 * In LIVE mode, redirects to the official MOPH Provider ID OAuth2 authorization URL.
 */
export async function GET(request: Request) {
  const mode = process.env.PROVIDER_ID_MODE || "SANDBOX";
  const url = new URL(request.url);
  const origin = process.env.APP_URL || url.origin;

  if (mode !== "LIVE") {
    const callbackUrl = new URL("/api/auth/provider-id/callback", origin);
    callbackUrl.searchParams.set("code", "SANDBOX_PROVIDER_CODE");
    callbackUrl.searchParams.set("state", "dentcc-sandbox");
    return NextResponse.redirect(callbackUrl);
  }

  const authUrl = new URL(
    process.env.PROVIDER_ID_AUTH_URL || "https://moph.id.th/oauth/redirect"
  );
  authUrl.searchParams.set("client_id", process.env.PROVIDER_ID_CLIENT_ID || "");
  authUrl.searchParams.set(
    "redirect_uri",
    process.env.PROVIDER_ID_REDIRECT_URI ||
      `${origin}/api/auth/provider-id/callback`
  );
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("state", "dentcc-moph");

  return NextResponse.redirect(authUrl);
}
