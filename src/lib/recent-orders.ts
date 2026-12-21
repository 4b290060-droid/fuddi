export type RecentOrderRecord = {
  id: number;
  type: "PICKUP" | "DELIVERY";
  status: string;
  totalAmount: number;
  createdAt: string;
};

const STORAGE_KEY = "fuddi_recent_orders_v1";
const MAX_RECORDS = 10;

export function getRecentOrders(): RecentOrderRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is RecentOrderRecord =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as RecentOrderRecord).id === "number" &&
        typeof (item as RecentOrderRecord).totalAmount === "number",
    );
  } catch {
    return [];
  }
}

export function saveRecentOrder(record: RecentOrderRecord): void {
  if (typeof window === "undefined") return;
  try {
    const current = getRecentOrders().filter((item) => item.id !== record.id);
    const next = [record, ...current].slice(0, MAX_RECORDS);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // 忽略無痕模式或容量限制錯誤
  }
}

export function updateRecentOrderStatus(id: number, status: string): void {
  if (typeof window === "undefined") return;
  try {
    const current = getRecentOrders();
    const next = current.map((item) =>
      item.id === id ? { ...item, status } : item,
    );
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // 忽略儲存錯誤
  }
}