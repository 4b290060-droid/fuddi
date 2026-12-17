import type { OrderStatus, OrderType } from "@prisma/client";
import { ORDER_STATUS_LABELS, ORDER_TYPE_LABELS } from "@/lib/order-status";

export type OrderSummaryItem = {
  name: string;
  quantity: number;
  price: number;
  subtotal: number;
};

export type OrderSummaryInput = {
  orderId: number;
  type: OrderType;
  status?: OrderStatus | null;
  customerName: string;
  customerPhone: string;
  deliveryAddress?: string | null;
  pickupTime?: string | null;
  note?: string | null;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  lineUserId?: string | null;
  items: OrderSummaryItem[];
};

export type OrderNotificationPayload = {
  channel: "line";
  event: "ORDER_CREATED" | "ORDER_STATUS_UPDATED";
  target: { lineUserId: string | null };
  text: string;
};

/**
 * LINE-friendly plain-text summary for order creation / status updates.
 * This is intentionally plain text so it can be reused by:
 * - LIFF display
 * - future LINE Messaging API push/reply
 * - future LIFF share messages
 */
export function formatOrderSummary(order: OrderSummaryInput): string {
  const typeLabel = ORDER_TYPE_LABELS[order.type];
  const statusLabel = order.status ? ORDER_STATUS_LABELS[order.status] : null;

  const lines: string[] = [
    `【富地食堂 Foodie 訂單】`,
    `訂單編號：#${order.orderId}`,
    `取餐方式：${typeLabel}`,
  ];

  if (statusLabel) lines.push(`訂單狀態：${statusLabel}`);
  lines.push(`姓名：${order.customerName}`);
  lines.push(`電話：${order.customerPhone}`);

  if (order.type === "DELIVERY") {
    lines.push(`外送地址：${order.deliveryAddress ?? "-"}`);
  } else {
    lines.push(`預計取餐時間：${order.pickupTime ?? "-"}`);
  }

  if (order.note) lines.push(`備註：${order.note}`);
  if (order.lineUserId) lines.push(`LINE User ID：${order.lineUserId}`);

  lines.push("", "品項：");
  for (const item of order.items) {
    lines.push(`- ${item.name} x${item.quantity} ($${item.subtotal})`);
  }

  lines.push(
    "",
    `餐點小計：$${order.subtotal}`,
    `運費：$${order.deliveryFee}`,
    `總計：$${order.totalAmount}`,
  );

  return lines.join("\n");
}

export function formatOrderStatusUpdateSummary(order: OrderSummaryInput): string {
  const statusLabel = order.status ? ORDER_STATUS_LABELS[order.status] : "已更新";
  const lines: string[] = [
    `【富地食堂 Foodie 訂單狀態更新】`,
    `訂單編號：#${order.orderId}`,
    `取餐方式：${ORDER_TYPE_LABELS[order.type]}`,
    `目前狀態：${statusLabel}`,
    `姓名：${order.customerName}`,
    `電話：${order.customerPhone}`,
  ];

  if (order.type === "DELIVERY") {
    lines.push(`外送地址：${order.deliveryAddress ?? "-"}`);
  } else {
    lines.push(`預計取餐時間：${order.pickupTime ?? "-"}`);
  }

  if (order.note) lines.push(`備註：${order.note}`);
  lines.push("", "品項：");
  for (const item of order.items) {
    lines.push(`- ${item.name} x${item.quantity}`);
  }
  lines.push("", `總計：$${order.totalAmount}`);

  return lines.join("\n");
}

export function buildOrderCreatedNotification(order: OrderSummaryInput): OrderNotificationPayload {
  return {
    channel: "line",
    event: "ORDER_CREATED",
    target: { lineUserId: order.lineUserId ?? null },
    text: formatOrderSummary(order),
  };
}

export function buildOrderStatusNotification(order: OrderSummaryInput): OrderNotificationPayload {
  return {
    channel: "line",
    event: "ORDER_STATUS_UPDATED",
    target: { lineUserId: order.lineUserId ?? null },
    text: formatOrderStatusUpdateSummary(order),
  };
}