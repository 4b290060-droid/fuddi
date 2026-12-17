import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canTransitionOrderStatus, getAllowedNextStatuses } from "@/lib/order-status";
import { requireAdminAuth } from "@/lib/admin-api-guard";
import { buildOrderStatusNotification, formatOrderStatusUpdateSummary } from "@/lib/order-summary";
import type { OrderStatus } from "@prisma/client";

type Ctx = { params: Promise<{ id: string }> | { id: string } };

export async function PATCH(request: Request, context: Ctx) {
  const unauthorized = requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  const params = await Promise.resolve(context.params);
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "訂單 ID 不正確。" }, { status: 400 });
  }

  let body: { status?: OrderStatus };
  try {
    body = (await request.json()) as { status?: OrderStatus };
  } catch {
    return NextResponse.json({ error: "無效的 JSON 格式。" }, { status: 400 });
  }

  const nextStatus = body.status;
  const validStatuses: OrderStatus[] = [
    "PENDING",
    "PREPARING",
    "READY",
    "OUT_FOR_DELIVERY",
    "COMPLETED",
    "CANCELLED",
  ];
  if (!nextStatus || !validStatuses.includes(nextStatus)) {
    return NextResponse.json({ error: "訂單狀態不正確。" }, { status: 400 });
  }

  const order = await prisma.order.findUnique({
    where: { id },
    include: { items: { orderBy: { id: "asc" } } },
  });
  if (!order) {
    return NextResponse.json({ error: "找不到訂單。" }, { status: 404 });
  }

  if (!canTransitionOrderStatus(order.type, order.status, nextStatus)) {
    return NextResponse.json(
      {
        error: `不允許的狀態流轉：${order.status} -> ${nextStatus}`,
        allowedNextStatuses: getAllowedNextStatuses(order.type, order.status),
      },
      { status: 400 },
    );
  }

  const updated = await prisma.order.update({
    where: { id },
    data: { status: nextStatus },
    include: { items: { orderBy: { id: "asc" } } },
  });

  const summaryInput = {
    orderId: updated.id,
    type: updated.type,
    status: updated.status,
    customerName: updated.customerName,
    customerPhone: updated.customerPhone,
    deliveryAddress: updated.deliveryAddress,
    pickupTime: updated.pickupTime,
    note: updated.note,
    subtotal: updated.subtotal,
    deliveryFee: updated.deliveryFee,
    totalAmount: updated.totalAmount,
    lineUserId: updated.lineUserId,
    items: updated.items.map((i) => ({
      name: i.name,
      quantity: i.quantity,
      price: i.price,
      subtotal: i.subtotal,
    })),
  };

  const summary = formatOrderStatusUpdateSummary(summaryInput);
  const notification = buildOrderStatusNotification(summaryInput);

  return NextResponse.json({ order: updated, summary, notification });
}