import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminAuth } from "@/lib/admin-api-guard";

function badRequest(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET(request: Request) {
  const unauthorized = await requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const categories = await prisma.category.findMany({
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      include: {
        items: {
          orderBy: { id: "asc" },
          select: {
            id: true,
            name: true,
            price: true,
            isAvailable: true,
            categoryId: true,
            imageUrl: true,
          },
        },
      },
    });

    return NextResponse.json({ categories });
  } catch (err) {
    console.error("[GET /api/admin/menu-items]", err);
    return NextResponse.json(
      { error: "伺服器查詢菜單庫存失敗。" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const unauthorized = await requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  let body: {
    categoryId?: number;
    name?: string;
    price?: number;
    isAvailable?: boolean;
    imageUrl?: string | null;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return badRequest("無效的 JSON 格式。");
  }

  const categoryId = Number(body.categoryId);
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const price = Number(body.price);
  const isAvailable =
    typeof body.isAvailable === "boolean" ? body.isAvailable : true;

  const rawImageUrl =
    typeof body.imageUrl === "string" ? body.imageUrl.trim() : "";
  const imageUrl =
    rawImageUrl &&
    (rawImageUrl.startsWith("/") ||
      rawImageUrl.startsWith("https://") ||
      rawImageUrl.startsWith("http://"))
      ? rawImageUrl
      : null;

  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    return badRequest("請選擇有效的餐點分類。");
  }
  if (!name) {
    return badRequest("請輸入餐點名稱。");
  }
  if (!Number.isInteger(price) || price < 0) {
    return badRequest("請輸入有效的整數價格。");
  }

  try {
    const category = await prisma.category.findUnique({
      where: { id: categoryId },
      select: { id: true },
    });
    if (!category) {
      return badRequest("找不到該分類。", 404);
    }

    const item = await prisma.menuItem.create({
      data: {
        categoryId,
        name,
        price,
        isAvailable,
        imageUrl,
      },
      select: {
        id: true,
        name: true,
        price: true,
        isAvailable: true,
        categoryId: true,
        imageUrl: true,
      },
    });

    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/admin/menu-items]", err);
    return NextResponse.json(
      { error: "新增餐點失敗。" },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  const unauthorized = await requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  let body: { id?: number; isAvailable?: boolean };
  try {
    body = (await request.json()) as { id?: number; isAvailable?: boolean };
  } catch {
    return badRequest("無效的 JSON 格式。");
  }

  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0) {
    return badRequest("餐點 ID 不正確。");
  }
  if (typeof body.isAvailable !== "boolean") {
    return badRequest("請提供 isAvailable（true/false）。");
  }

  try {
    const existing = await prisma.menuItem.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) {
      return badRequest("找不到該餐點。", 404);
    }

    const updated = await prisma.menuItem.update({
      where: { id },
      data: { isAvailable: body.isAvailable },
      select: {
        id: true,
        name: true,
        price: true,
        isAvailable: true,
        categoryId: true,
      },
    });

    return NextResponse.json({ item: updated });
  } catch (err) {
    console.error("[PATCH /api/admin/menu-items]", err);
    return NextResponse.json(
      { error: "更新庫存狀態失敗。" },
      { status: 500 },
    );
  }
}