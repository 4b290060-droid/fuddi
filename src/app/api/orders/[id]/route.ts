import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id: rawId } = await context.params;
  const orderId = Number(rawId);

  if (!Number.isInteger(orderId) || orderId <= 0) {
    return NextResponse.json({ error: "訂單編號不正確。" }, { status: 400 });
  }

  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        type: true,
        status: true,
        customerName: true,
        deliveryAddress: true,
        pickupTime: true,
        note: true,
        subtotal: true,
        deliveryFee: true,
        totalAmount: true,
        createdAt: true,
        updatedAt: true,
        items: {
          orderBy: { id: "asc" },
          select: {
            id: true,
            name: true,
            price: true,
            quantity: true,
            subtotal: true,
          },
        },
      },
    });

    if (!order) {
      return NextResponse.json({ error: "找不到該筆訂單。" }, { status: 404 });
    }

    const sanitizedNote = order.note
      ? order.note.replace(/\[IP:[^\]]+\]/g, "").trim() || null
      : null;

    return NextResponse.json({
      order: {
        ...order,
        note: sanitizedNote,
      },
    });
  } catch (err) {
    console.error("[GET /api/orders/[id]]", err);
    return NextResponse.json(
      { error: "查詢訂單進度失敗。" },
      { status: 500 },
    );
  }
}