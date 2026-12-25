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

const OTHER_COUNTIES = [
  "嘉義", "台北", "臺北", "新北", "桃園", "台中", "臺中", "台南", "臺南",
  "高雄", "基隆", "新竹", "苗栗", "彰化", "南投", "屏東", "宜蘭", "花蓮",
  "台東", "臺東", "澎湖", "金門", "連江",
];

const OTHER_YUNLIN_TOWNSHIPS = [
  "斗六", "斗南", "虎尾", "西螺", "土庫", "古坑", "大埤", "莿桐", "林內",
  "二崙", "崙背", "麥寮", "東勢", "褒忠", "台西", "臺西", "元長", "四湖",
  "口湖", "水林",
];

export function isInBeigangTownship(address: string): boolean {
  const normalized = address.replace(/\s+/g, "").replace(/臺/g, "台");
  if (!normalized) return false;

  // 只要出現其他縣市（例如：嘉義縣北港鎮、嘉義市北港路）一律不算北港鎮內
  if (OTHER_COUNTIES.some((c) => normalized.includes(c.replace(/臺/g, "台")))) {
    return false;
  }

  // 只要出現雲林其他鄉鎮（例如：水林鄉北港路）一律不算北港鎮內
  if (OTHER_YUNLIN_TOWNSHIPS.some((t) => normalized.includes(t.replace(/臺/g, "台")))) {
    return false;
  }

  return normalized.includes("北港") || /^651/.test(normalized);
}