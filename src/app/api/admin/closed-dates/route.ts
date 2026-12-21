import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminAuth } from "@/lib/admin-api-guard";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  const authError = await requireAdminAuth(request);
  if (authError) return authError;

  try {
    const { searchParams } = new URL(request.url);
    const month = searchParams.get("month");
    const closedDates = await prisma.storeClosedDate.findMany({
      where:
        month && /^\d{4}-\d{2}$/.test(month)
          ? { date: { startsWith: `${month}-` } }
          : undefined,
      orderBy: { date: "asc" },
    });
    return NextResponse.json({ closedDates });
  } catch (err) {
    console.error("[GET /api/admin/closed-dates]", err);
    return NextResponse.json({ error: "????????" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const authError = await requireAdminAuth(request);
  if (authError) return authError;

  let body: { date?: string; reason?: string | null };
  try {
    body = (await request.json()) as { date?: string; reason?: string | null };
  } catch {
    return NextResponse.json({ error: "??? JSON ???" }, { status: 400 });
  }

  const date = body.date?.trim();
  if (!date || !DATE_RE.test(date)) {
    return NextResponse.json({ error: "?????? YYYY-MM-DD?" }, { status: 400 });
  }

  const reason = typeof body.reason === "string" ? body.reason.trim() || null : null;

  try {
    const closedDate = await prisma.storeClosedDate.upsert({
      where: { date },
      update: { reason },
      create: { date, reason },
    });
    return NextResponse.json({ closedDate });
  } catch (err) {
    console.error("[POST /api/admin/closed-dates]", err);
    return NextResponse.json({ error: "????????" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const authError = await requireAdminAuth(request);
  if (authError) return authError;

  const { searchParams } = new URL(request.url);
  const date = searchParams.get("date")?.trim();
  if (!date || !DATE_RE.test(date)) {
    return NextResponse.json({ error: "?????? YYYY-MM-DD?" }, { status: 400 });
  }

  try {
    await prisma.storeClosedDate.deleteMany({ where: { date } });
    return NextResponse.json({ ok: true, date });
  } catch (err) {
    console.error("[DELETE /api/admin/closed-dates]", err);
    return NextResponse.json({ error: "????????" }, { status: 500 });
  }
}
