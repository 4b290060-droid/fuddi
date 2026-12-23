import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_SESSION_COOKIE = "foodie_admin_session";

const SESSION_PAYLOAD = "foodie-admin-session-v1";

export function getAdminPasscode(): string {
  const configured = process.env.ADMIN_PASSCODE?.trim();
  if (configured) return configured;
  // Dev fallback so local workflow/smoke tests still work; set ADMIN_PASSCODE in real deployments.
  return "admin";
}

export function isUsingDefaultAdminPasscode(): boolean {
  return !process.env.ADMIN_PASSCODE?.trim();
}

function sign(value: string, secret: string): string {
  return createHmac("sha256", secret).update(value).digest("hex");
}

function getSessionSecret(): string {
  const configured = process.env.ADMIN_SESSION_SECRET?.trim();
  if (configured) return configured;
  return getAdminPasscode();
}

export function createAdminSessionToken(): string {
  return sign(SESSION_PAYLOAD, getSessionSecret());
}

export function verifyAdminSessionToken(token: string | undefined | null): boolean {
  if (!token) return false;
  const expected = createAdminSessionToken();
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function isAdminAuthenticatedFromCookies(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  return verifyAdminSessionToken(token);
}

export function isAdminAuthenticatedFromRequest(request: Request): boolean {
  const cookieHeader = request.headers.get("cookie") || "";
  const token = getCookieFromHeader(cookieHeader, ADMIN_SESSION_COOKIE);
  return verifyAdminSessionToken(token);
}

function getCookieFromHeader(cookieHeader: string, name: string): string | null {
  // Minimal cookie parser to avoid extra dependencies.
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const [rawName, ...rest] = part.trim().split("=");
    if (rawName === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export function getAdminSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12, // 12 hours
  };
}
