import type { OrderStatus, OrderType } from "@prisma/client";

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: "待接單",
  PREPARING: "製作中",
  READY: "可取餐",
  OUT_FOR_DELIVERY: "外送中",
  COMPLETED: "已完成",
  CANCELLED: "已取消",
};

export const ORDER_TYPE_LABELS: Record<OrderType, string> = {
  PICKUP: "自取",
  DELIVERY: "外送",
};

const PICKUP_FLOW: OrderStatus[] = ["PENDING", "PREPARING", "READY", "COMPLETED"];
const DELIVERY_FLOW: OrderStatus[] = ["PENDING", "PREPARING", "OUT_FOR_DELIVERY", "COMPLETED"];

export function getAllowedNextStatuses(type: OrderType, current: OrderStatus): OrderStatus[] {
  if (current === "COMPLETED" || current === "CANCELLED") return [];

  const flow = type === "PICKUP" ? PICKUP_FLOW : DELIVERY_FLOW;
  const idx = flow.indexOf(current);
  const next: OrderStatus[] = [];

  if (idx >= 0 && idx < flow.length - 1) {
    next.push(flow[idx + 1]);
  }

  // Allow cancellation from any non-terminal state.
  next.push("CANCELLED");

  return next;
}

export function canTransitionOrderStatus(
  type: OrderType,
  from: OrderStatus,
  to: OrderStatus,
): boolean {
  return getAllowedNextStatuses(type, from).includes(to);
}