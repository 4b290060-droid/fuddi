import type { OrderType } from "@prisma/client";

/**
 * Fulfillment pricing rules (single source of truth for calculation logic).
 * - Pickup: shipping/delivery fee is always 0.
 * - Delivery: flat delivery fee (default NT$60), configurable via StoreConfig.deliveryFee.
 */
export const DEFAULT_DELIVERY_FEE = 60;
export const PICKUP_DELIVERY_FEE = 0;

// Backward-compatible named export used by existing UI.
export const DELIVERY_FEE = DEFAULT_DELIVERY_FEE;

export function normalizeDeliveryFee(value: unknown): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 500) return DEFAULT_DELIVERY_FEE;
  return n;
}

export function getDeliveryFee(type: OrderType, configuredDeliveryFee: number = DEFAULT_DELIVERY_FEE): number {
  if (type === "PICKUP") return PICKUP_DELIVERY_FEE;
  return normalizeDeliveryFee(configuredDeliveryFee);
}

export function calculateOrderTotals(
  items: Array<{ price: number; quantity: number }>,
  type: OrderType,
  configuredDeliveryFee: number = DEFAULT_DELIVERY_FEE,
) {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const deliveryFee = getDeliveryFee(type, configuredDeliveryFee);
  const totalAmount = subtotal + deliveryFee;

  return { subtotal, deliveryFee, totalAmount };
}