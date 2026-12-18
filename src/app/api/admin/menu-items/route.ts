import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminAuth } from "@/lib/admin-api-guard";

function badRequest(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET(request: Request) {
  const unauthorized = await requireAdminAuth(request);
  if (unauthorized) return unauthorized;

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
        },
      },
    },
  });

  return NextResponse.json({ categories });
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
}