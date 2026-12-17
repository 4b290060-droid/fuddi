import { NextResponse } from "next/server";
import { isAdminAuthenticatedFromRequest } from "@/lib/admin-auth";

export function requireAdminAuth(request: Request) {
  if (isAdminAuthenticatedFromRequest(request)) return null;
  return NextResponse.json({ error: "未授權，請先登入後台。" }, { status: 401 });
}