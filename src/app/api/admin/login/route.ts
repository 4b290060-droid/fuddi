import { NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  createAdminSessionToken,
  getAdminPasscode,
  getAdminSessionCookieOptions,
} from "@/lib/admin-auth";

export async function POST(request: Request) {
  let body: { passcode?: string };
  try {
    body = (await request.json()) as { passcode?: string };
  } catch {
    return NextResponse.json({ error: "無效的 JSON 格式。" }, { status: 400 });
  }

  const passcode = (body.passcode ?? "").trim();
  if (!passcode) {
    return NextResponse.json({ error: "請輸入後台通關碼。" }, { status: 400 });
  }

  if (passcode !== getAdminPasscode()) {
    return NextResponse.json({ error: "通關碼錯誤。" }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_SESSION_COOKIE, createAdminSessionToken(), getAdminSessionCookieOptions());
  return res;
}