import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdminAuth } from "@/lib/admin-api-guard";

const PHONE_REGEX = /^09\d{8}$/;

function normalizePhone(raw: string): string {
  return raw.replace(/[-\s]/g, "").trim();
}

function badRequest(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function getPrismaCode(err: unknown): string | undefined {
  if (err instanceof Prisma.PrismaClientKnownRequestError) return err.code;
  if (err instanceof Prisma.PrismaClientInitializationError) return err.errorCode ?? "INIT";
  return undefined;
}

export async function GET(request: Request) {
  const unauthorized = await requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const { searchParams } = new URL(request.url);
    const activeOnly = searchParams.get("activeOnly") === "true";
    const query = normalizePhone(searchParams.get("q") ?? "");

    const phones = await prisma.blockedPhone.findMany({
      where: {
        ...(activeOnly ? { isActive: true } : {}),
        ...(query ? { phone: { contains: query } } : {}),
      },
      orderBy: [{ isActive: "desc" }, { updatedAt: "desc" }],
    });

    return NextResponse.json({ phones });
  } catch (err) {
    const code = getPrismaCode(err);
    console.error("[GET /api/admin/blocked-phones]", code, err);
    return NextResponse.json(
      { error: "伺服器查詢黑名單失敗。", code },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const unauthorized = await requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  let body: {
    phone?: string;
    reason?: string;
    incrementNoShow?: boolean;
    activateThreshold?: number;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return badRequest("無效的 JSON 格式。");
  }

  const phone = normalizePhone(body.phone ?? "");
  if (!PHONE_REGEX.test(phone)) {
    return badRequest("請輸入有效的台灣手機號碼（09 開頭共 10 碼）。");
  }

  const reason = body.reason?.trim() || null;
  const incrementNoShow = body.incrementNoShow ?? false;
  const threshold =
    typeof body.activateThreshold === "number" && body.activateThreshold >= 1
      ? Math.floor(body.activateThreshold)
      : 1;

  try {
    const existing = await prisma.blockedPhone.findUnique({ where: { phone } });

    if (!existing) {
      const shouldActivate = !incrementNoShow || 1 >= threshold;
      const created = await prisma.blockedPhone.create({
        data: {
          phone,
          reason,
          noShowCount: 1,
          isActive: shouldActivate,
        },
      });
      return NextResponse.json({ phone: created }, { status: 201 });
    }

    const nextCount = incrementNoShow ? existing.noShowCount + 1 : existing.noShowCount;
    const nextActive = incrementNoShow ? existing.isActive || nextCount >= threshold : true;

    const updated = await prisma.blockedPhone.update({
      where: { phone },
      data: {
        noShowCount: nextCount,
        isActive: nextActive,
        reason: reason ?? existing.reason,
      },
    });

    return NextResponse.json({ phone: updated });
  } catch (err) {
    const code = getPrismaCode(err);
    console.error("[POST /api/admin/blocked-phones]", code, err);
    return NextResponse.json(
      { error: "新增或更新黑名單失敗。", code },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  const unauthorized = await requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  let body: {
    id?: number;
    phone?: string;
    isActive?: boolean;
    reason?: string | null;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return badRequest("無效的 JSON 格式。");
  }

  if (typeof body.isActive !== "boolean" && body.reason === undefined) {
    return badRequest("請提供 isActive 或 reason。");
  }

  const id = typeof body.id === "number" && Number.isInteger(body.id) ? body.id : null;
  const phone = body.phone ? normalizePhone(body.phone) : null;

  if (!id && !phone) {
    return badRequest("請提供 id 或 phone。");
  }

  try {
    const target = id
      ? await prisma.blockedPhone.findUnique({ where: { id } })
      : await prisma.blockedPhone.findUnique({ where: { phone: phone! } });

    if (!target) {
      return badRequest("找不到該黑名單紀錄。", 404);
    }

    const updated = await prisma.blockedPhone.update({
      where: { id: target.id },
      data: {
        ...(typeof body.isActive === "boolean" ? { isActive: body.isActive } : {}),
        ...(body.reason !== undefined ? { reason: body.reason?.trim() || null } : {}),
      },
    });

    return NextResponse.json({ phone: updated });
  } catch (err) {
    const code = getPrismaCode(err);
    console.error("[PATCH /api/admin/blocked-phones]", code, err);
    return NextResponse.json(
      { error: "更新黑名單失敗。", code },
      { status: 500 },
    );
  }
}