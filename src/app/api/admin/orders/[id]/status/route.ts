import { NextResponse } from "next/server";
import type { OrderStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdminAuth } from "@/lib/admin-api-guard";
import { notifyOrderViaLine } from "@/lib/line-push";
import {
  buildOrderStatusNotification,
  formatOrderStatusUpdateSummary,
} from "@/lib/order-summary";

const ALLOWED_TRANSITIONS: Record<string, Record<string, OrderStatus[]>> = {
  PICKUP: {
    PENDING: ["PREPARING", "CANCELLED"],
    PREPARING: ["READY", "CANCELLED"],
    READY: ["COMPLETED", "CANCELLED"],
    COMPLETED: [],
    CANCELLED: [],
  },
  DELIVERY: {
    PENDING: ["PREPARING", "CANCELLED"],
    PREPARING: ["OUT_FOR_DELIVERY", "CANCELLED"],
    OUT_FOR_DELIVERY: ["COMPLETED", "CANCELLED"],
    COMPLETED: [],
    CANCELLED: [],
  },
};

// 只在關鍵節點推播給顧客，避免 PENDING / PREPARING 消耗免費額度
// 若想更省，可只保留 READY / COMPLETED / CANCELLED（或只留 COMPLETED / CANCELLED）
const NOTIFY_DELIVERY_STATUSES = new Set<OrderStatus>([
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "CANCELLED",
]);

const NOTIFY_PICKUP_STATUSES = new Set<OrderStatus>([
  "PREPARING",
  "READY",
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
  if (!nextStatus) {
    return badRequest("請提供目標訂單狀態。");
  }

  try {
    const existing = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!existing) {
      return badRequest("找不到該訂單。", 404);
    }

    const allowedNext =
      ALLOWED_TRANSITIONS[existing.type]?.[existing.status] ?? [];
    if (!allowedNext.includes(nextStatus)) {
      return badRequest(
        `不允許從 ${existing.status} 變更為 ${nextStatus}。`,
        400,
      );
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

    let linePushResult: {
      attempted: boolean;
      delivered: boolean;
      reason?: string;
    } = {
      attempted: false,
      delivered: false,
      reason: "非通知節點（已節省額度）",
    };

   if (updated.lineUserId && ((updated.type === "DELIVERY" ? NOTIFY_DELIVERY_STATUSES : NOTIFY_PICKUP_STATUSES).has(updated.status))) {
      try {
        await notifyOrderViaLine({
          customerLineUserId: updated.lineUserId,
          text: notification.text,
        });
        linePushResult = {
          attempted: true,
          delivered: true,
        };
      } catch (err) {
        console.error("[LINE Push status update failed]", err);
        linePushResult = {
          attempted: true,
          delivered: false,
          reason: "推播呼叫發生例外",
        };
      }
    } else if (!updated.lineUserId) {
      linePushResult = {
        attempted: false,
        delivered: false,
        reason: "未綁定 lineUserId",
      };
    }

    return NextResponse.json({
      order: updated,
      summary,
      notification: {
        ...notification,
        linePush: linePushResult,
      },
    });
  } catch (err) {
    console.error("[PATCH /api/admin/orders/[id]/status]", err);
    return NextResponse.json(
      { error: "更新訂單狀態失敗。" },
      { status: 500 },
    );
  }
}