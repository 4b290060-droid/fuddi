import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminAuth } from "@/lib/admin-api-guard";
import { notifyOrderViaLine } from "@/lib/line-push";
import {
  buildOrderStatusNotification,
  formatOrderStatusUpdateSummary,
} from "@/lib/order-summary";
import type { OrderStatus } from "@prisma/client";

const ALLOWED_STATUSES = new Set<OrderStatus>([
  "PENDING",
  "PREPARING",
  "READY",
  "OUT_FOR_DELIVERY",
  "COMPLETED",
  "CANCELLED",
]);

function badRequest(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const unauthorized = await requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  const { id: rawId } = await context.params;
  const orderId = Number(rawId);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return badRequest("訂單 ID 不正確。");
  }

  let body: { status?: string };
  try {
    body = (await request.json()) as { status?: string };
  } catch {
    return badRequest("無效的 JSON 格式。");
  }

  const nextStatus = body.status?.trim() as OrderStatus | undefined;
  if (!nextStatus || !ALLOWED_STATUSES.has(nextStatus)) {
    return badRequest("不支援的訂單狀態。");
  }

  try {
    const existing = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!existing) {
      return badRequest("找不到該訂單。", 404);
    }

    const updated = await prisma.order.update({
      where: { id: orderId },
      data: { status: nextStatus },
      include: { items: true },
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

    if (updated.lineUserId) {
      await notifyOrderViaLine({
        customerLineUserId: updated.lineUserId,
        text: notification.text,
      });
    }

    return NextResponse.json({
      order: updated,
      summary,
      notification,
    });
  } catch (err) {
    console.error("[PATCH /api/admin/orders/[id]/status]", err);
    return NextResponse.json(
      { error: "更新訂單狀態失敗。" },
      { status: 500 },
    );
  }
}