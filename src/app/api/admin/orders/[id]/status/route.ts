import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminAuth } from "@/lib/admin-api-guard";
import { notifyOrderViaLine } from "@/lib/line-push";
import {
  buildOrderStatusNotification,
  formatOrderStatusUpdateSummary,
} from "@/lib/order-summary";
import type { OrderStatus, OrderType } from "@prisma/client";

const ALLOWED_STATUSES = new Set<OrderStatus>([
  "PENDING",
  "PREPARING",
  "READY",
  "OUT_FOR_DELIVERY",
  "COMPLETED",
  "CANCELLED",
]);

const TERMINAL_STATUSES = new Set<OrderStatus>(["COMPLETED", "CANCELLED"]);

const ALLOWED_NEXT_STATUSES: Record<OrderType, Record<OrderStatus, OrderStatus[]>> = {
  PICKUP: {
    PENDING: ["PREPARING", "CANCELLED"],
    PREPARING: ["READY", "CANCELLED"],
    READY: ["COMPLETED", "CANCELLED"],
    OUT_FOR_DELIVERY: ["COMPLETED", "CANCELLED"],
    COMPLETED: [],
    CANCELLED: [],
  },
  DELIVERY: {
    PENDING: ["PREPARING", "CANCELLED"],
    PREPARING: ["OUT_FOR_DELIVERY", "CANCELLED"],
    OUT_FOR_DELIVERY: ["COMPLETED", "CANCELLED"],
    READY: ["COMPLETED", "CANCELLED"],
    COMPLETED: [],
    CANCELLED: [],
  },
};

function badRequest(message: string, status = 400, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: message, ...extra }, { status });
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
      return badRequest("找不到該筆訂單。", 404);
    }

    if (nextStatus !== existing.status) {
      if (TERMINAL_STATUSES.has(existing.status)) {
        return badRequest("已完成或已取消的訂單無法再變更狀態。", 400, {
          currentStatus: existing.status,
          allowedNextStatuses: [],
        });
      }

      const allowedNext =
        ALLOWED_NEXT_STATUSES[existing.type]?.[existing.status] ?? [];
      if (!allowedNext.includes(nextStatus)) {
        return badRequest(
          `不合法的狀態流轉：${existing.status} -> ${nextStatus}`,
          400,
          {
            currentStatus: existing.status,
            allowedNextStatuses: allowedNext,
          },
        );
      }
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