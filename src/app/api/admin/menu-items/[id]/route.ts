import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminAuth } from "@/lib/admin-api-guard";

type Ctx = { params: Promise<{ id: string }> | { id: string } };

function normalizeImageUrl(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith("/") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://")
  ) {
    return trimmed;
  }
  return null;
}

export async function PATCH(request: Request, context: Ctx) {
  const unauthorized = await requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  const params = await Promise.resolve(context.params);
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "餐點 ID 不正確。" }, { status: 400 });
  }

  let body: {
    isAvailable?: boolean;
    unavailableUntil?: string | null;
    price?: number;
    imageUrl?: string | null;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "無效的 JSON 格式。" }, { status: 400 });
  }

  const data: {
    isAvailable?: boolean;
    unavailableUntil?: Date | null;
    price?: number;
    imageUrl?: string | null;
  } = {};

  if (body.isAvailable !== undefined) {
    if (typeof body.isAvailable !== "boolean") {
      return NextResponse.json({ error: "isAvailable 必須是布林值。" }, { status: 400 });
    }
    data.isAvailable = body.isAvailable;
  }

  if (body.unavailableUntil !== undefined) {
    if (body.unavailableUntil === null) {
      data.unavailableUntil = null;
    } else if (typeof body.unavailableUntil === "string") {
      const parsed = new Date(body.unavailableUntil);
      if (Number.isNaN(parsed.getTime())) {
        return NextResponse.json(
          { error: "unavailableUntil 日期格式不正確。" },
          { status: 400 }
        );
      }
      data.unavailableUntil = parsed;
    } else {
      return NextResponse.json(
        { error: "unavailableUntil 格式不正確。" },
        { status: 400 }
      );
    }
  }

  if (data.isAvailable === true && body.unavailableUntil === undefined) {
    data.unavailableUntil = null;
  }

  if (body.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isInteger(price) || price < 0 || price > 100000) {
      return NextResponse.json({ error: "價格必須是 0 到 100000 的整數。" }, { status: 400 });
    }
    data.price = price;
  }

  if (body.imageUrl !== undefined) {
    if (body.imageUrl !== null && typeof body.imageUrl !== "string") {
      return NextResponse.json({ error: "imageUrl 格式不正確。" }, { status: 400 });
    }
    data.imageUrl = normalizeImageUrl(body.imageUrl);
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "沒有可更新的欄位。" }, { status: 400 });
  }

  const existing = await prisma.menuItem.findUnique({ where: { id }, select: { id: true } });
  if (!existing) {
    return NextResponse.json({ error: "找不到餐點。" }, { status: 404 });
  }

  const updated = await prisma.menuItem.update({
    where: { id },
    data,
    select: {
      id: true,
      name: true,
      price: true,
      isAvailable: true,
      unavailableUntil: true,
      categoryId: true,
      imageUrl: true,
      updatedAt: true,
    },
  });

  return NextResponse.json({ item: updated });
}