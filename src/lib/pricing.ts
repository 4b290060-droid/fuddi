import type { OrderType } from "@prisma/client";

export const DELIVERY_MIN_SUBTOTAL = 300;
export const DEFAULT_DELIVERY_FEE = 0;
export const DELIVERY_FEE = DEFAULT_DELIVERY_FEE;

export function normalizeDeliveryFee(fee: unknown): number {
  const n = Number(fee);
  if (!Number.isInteger(n) || n < 0 || n > 500) return DEFAULT_DELIVERY_FEE;
  return n;
}

export function getDeliveryFee(
  type: OrderType,
  _configuredDeliveryFee: number = DEFAULT_DELIVERY_FEE,
): number {
  void _configuredDeliveryFee;
  return type === "DELIVERY" ? 0 : 0;
}

export function calculateOrderTotals(
  items: Array<{ price: number; quantity: number }>,
  orderType: OrderType,
  configuredDeliveryFee: number = DEFAULT_DELIVERY_FEE,
) {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const deliveryFee = getDeliveryFee(orderType, configuredDeliveryFee);
  const totalAmount = subtotal + deliveryFee;

  return { subtotal, deliveryFee, totalAmount };
}

export function formatPrice(amount: number): string {
  return `NT$${amount.toLocaleString("en-US")}`;
}