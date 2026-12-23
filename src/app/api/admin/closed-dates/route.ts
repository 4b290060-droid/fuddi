import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAdminAuthenticatedFromRequest } from "@/lib/admin-auth";

const ALLOWED_PERIODS = new Set(["FULL", "AM", "PM"]);

function normalizePeriod(raw: unknown): "FULL" | "AM" | "PM" {
  if (typeof raw === "string") {
    const upper = raw.trim().toUpperCase();
    if (ALLOWED_PERIODS.has(upper)) {
      return upper as "FULL" | "AM" | "PM";
    }
  }
  return "FULL";
}

function unauthorized() {
  return NextResponse.json({ error: "未授權的管理員請求" }, { status: 401 });
}

export async function GET(req: NextRequest) {
  if (!isAdminAuthenticatedFromRequest(req)) return unauthorized();

  const month = req.nextUrl.searchParams.get("month");
  try {
    const closedDates = await prisma.storeClosedDate.findMany({
      where:
        month && /^\d{4}-\d{2}$/.test(month)
          ? { date: { startsWith: `${month}-` } }
          : undefined,
      orderBy: { date: "asc" },
    });

    return NextResponse.json({
      closedDates: closedDates.map((row) => ({
        ...row,
        period: normalizePeriod((row as { period?: string | null }).period),
      })),
    });
  } catch (err) {
    console.error("[GET /api/admin/closed-dates]", err);
    return NextResponse.json({ error: "載入公休日失敗" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isAdminAuthenticatedFromRequest(req)) return unauthorized();

  let body: { date?: unknown; reason?: unknown; period?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "無效的 JSON 請求內容" }, { status: 400 });
  }

  const date = typeof body.date === "string" ? body.date.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: "日期格式須為 YYYY-MM-DD" }, { status: 400 });
  }

  const reason =
    typeof body.reason === "string" && body.reason.trim()
      ? body.reason.trim().slice(0, 100)
      : null;
  const period = normalizePeriod(body.period);

  try {
    const closedDate = await prisma.storeClosedDate.upsert({
      where: { date },
      update: { reason, period },
      create: { date, reason, period },
    });

    return NextResponse.json({ closedDate });
  } catch (err) {
    console.error("[POST /api/admin/closed-dates]", err);
    return NextResponse.json({ error: "儲存公休日失敗" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  if (!isAdminAuthenticatedFromRequest(req)) return unauthorized();

  const date = req.nextUrl.searchParams.get("date")?.trim() ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: "日期格式須為 YYYY-MM-DD" }, { status: 400 });
  }

  try {
    await prisma.storeClosedDate.deleteMany({ where: { date } });
    return NextResponse.json({ ok: true, date });
  } catch (err) {
    console.error("[DELETE /api/admin/closed-dates]", err);
    return NextResponse.json({ error: "刪除公休日失敗" }, { status: 500 });
  }
}