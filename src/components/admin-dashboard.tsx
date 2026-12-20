"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatPrice } from "@/lib/pricing";

type OrderingMode = "OPEN" | "PAUSED" | "CLOSED";
type TabKey = "orders" | "inventory" | "revenue" | "history";

const OUTSIDE_BEIGANG_PENDING_TAG = "[北港鎮外-待老闆確認外送與運費]";

export type AdminOrderItem = {
  id: number | string;
  menuItemId?: number;
  name?: string;
  nameSnapshot?: string;
  price?: number;
  priceSnapshot?: number;
  quantity: number;
  subtotal?: number;
};

export type AdminOrder = {
  id: number | string;
  orderNumber?: string;
  type: "PICKUP" | "DELIVERY" | string;
  status: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress?: string | null;
  pickupTime?: string | null;
  note?: string | null;
  lineUserId?: string | null;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  createdAt: string;
  updatedAt?: string;
  items: AdminOrderItem[];
};

export type MenuItemRow = {
  id: number;
  name: string;
  price: number;
  isAvailable: boolean;
  categoryId: number;
};

export type CategoryRow = {
  id: number;
  name: string;
  items: MenuItemRow[];
};

export type BlockedPhoneRow = {
  id: number | string;
  phone: string;
  reason?: string | null;
  noShowCount?: number;
  createdAt?: string;
};

export type RevenueSummary = {
  today?: number;
  todayAmount?: number;
  todayCount?: number;
  last7Days?: number;
  weekAmount?: number;
  weekCount?: number;
  last30Days?: number;
  monthAmount?: number;
  monthCount?: number;
  avgOrderValue?: number;
  pickupCount?: number;
  pickupAmount?: number;
  deliveryCount?: number;
  deliveryAmount?: number;
  orderCount30Days?: number;
};

export type AdminDashboardProps = {
  initialOrders?: AdminOrder[];
  initialCategories?: CategoryRow[];
  usingDefaultPasscode?: boolean;
  initialStoreStatus?: {
    orderingMode?: OrderingMode | string;
    statusNote?: string | null;
  };
};

const ORDER_STATUS_LABEL: Record<string, string> = {
  PENDING: "待處理",
  PREPARING: "製作中",
  ACCEPTED: "製作中",
  READY: "可取餐",
  OUT_FOR_DELIVERY: "外送中",
  COMPLETED: "已完成",
  CANCELLED: "已取消",
};

const NEXT_STATUSES_BY_TYPE: Record<string, Record<string, string[]>> = {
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

function normalizeOrderingMode(raw?: string | null): OrderingMode {
  if (raw === "PAUSED" || raw === "CLOSED" || raw === "OPEN") return raw;
  return "OPEN";
}

function getOrderItemName(item: AdminOrderItem): string {
  return item.nameSnapshot ?? item.name ?? "餐點";
}

function getOrderItemPrice(item: AdminOrderItem): number {
  return item.priceSnapshot ?? item.price ?? 0;
}

function formatDateTime(raw?: string) {
  if (!raw) return "-";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString("zh-TW", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

async function readJsonSafe<T>(res: Response): Promise<T | null> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function playDingDongChime() {
  if (typeof window === "undefined") return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const cycleStarts = [0, 1.25, 2.5, 3.75]; // 4 輪，總長約 5 秒
    const notes: Array<{ freq: number; start: number; duration: number }> = [];

    for (const base of cycleStarts) {
      notes.push(
        { freq: 880, start: base, duration: 0.22 }, // 叮
        { freq: 659.25, start: base + 0.25, duration: 0.48 }, // 咚
      );
    }

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(n.freq, ctx.currentTime + n.start);

      gain.gain.setValueAtTime(0.0001, ctx.currentTime + n.start);
      gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + n.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        ctx.currentTime + n.start + n.duration,
      );

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + n.start);
      osc.stop(ctx.currentTime + n.start + n.duration + 0.05);
    }

    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 5600);
  } catch {
    // 瀏覽器尚未解鎖音訊時略過
  }
}

export function AdminDashboard({
  initialOrders = [],
  initialCategories = [],
  usingDefaultPasscode = false,
  initialStoreStatus,
}: AdminDashboardProps) {
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<TabKey>("orders");
  const [expandedOrderId, setExpandedOrderId] = useState<string | number | null>(null);
  const [orders, setOrders] = useState<AdminOrder[]>(initialOrders);
  const [categories, setCategories] = useState<CategoryRow[]>(initialCategories);
  const [blockedPhones, setBlockedPhones] = useState<BlockedPhoneRow[]>([]);
  const [revenue, setRevenue] = useState<RevenueSummary | null>(null);

  const [newOrderAlert, setNewOrderAlert] = useState<AdminOrder[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const hasInitializedOrdersRef = useRef(false);
  const seenOrderIdsRef = useRef<Set<string>>(new Set());

  const [orderingMode, setOrderingMode] = useState<OrderingMode>(
    normalizeOrderingMode(initialStoreStatus?.orderingMode),
  );
  const [statusNote, setStatusNote] = useState(initialStoreStatus?.statusNote ?? "");
  const [savingStoreStatus, setSavingStoreStatus] = useState(false);
  const [storeStatusMsg, setStoreStatusMsg] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<number | "ALL">("ALL");
  const [priceDrafts, setPriceDrafts] = useState<Record<number, string>>(() => {
    const map: Record<number, string> = {};
    for (const cat of initialCategories) {
      for (const item of cat.items ?? []) {
        map[item.id] = String(item.price);
      }
    }
    return map;
  });

  const [newItemCategoryId, setNewItemCategoryId] = useState<number | "">(
    initialCategories[0]?.id ?? "",
  );
  const [newItemName, setNewItemName] = useState("");
  const [newItemPrice, setNewItemPrice] = useState("");
  const [newItemAvailable, setNewItemAvailable] = useState(true);
  const [inventoryMsg, setInventoryMsg] = useState<string | null>(null);

  const [newPhone, setNewPhone] = useState("");
  const [newReason, setNewReason] = useState("");
  const [cleanupMsg, setCleanupMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(initialOrders.length === 0);
  const [busyId, setBusyId] = useState<string | number | null>(null);

  const handleUnauthorized = useCallback(() => {
    router.push("/admin/login");
  }, [router]);

  const syncNewOrderAlert = useCallback(
    (list: AdminOrder[]) => {
      const currentIds = new Set(list.map((o) => String(o.id)));

      if (!hasInitializedOrdersRef.current) {
        seenOrderIdsRef.current = currentIds;
        hasInitializedOrdersRef.current = true;
        return;
      }

      const incomingPending = list.filter(
        (o) => o.status === "PENDING" && !seenOrderIdsRef.current.has(String(o.id)),
      );

      seenOrderIdsRef.current = currentIds;

      if (incomingPending.length > 0) {
        setNewOrderAlert((prev) => {
          const existingIds = new Set(prev.map((o) => String(o.id)));
          const merged = [...prev];
          for (const item of incomingPending) {
            if (!existingIds.has(String(item.id))) {
              merged.push(item);
            }
          }
          return merged;
        });
        if (soundEnabled) {
          playDingDongChime();
        }
      }
    },
    [soundEnabled],
  );

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [ordersRes, revRes, menuRes, blockRes, storeRes] = await Promise.all([
        fetch("/api/admin/orders", { cache: "no-store" }),
        fetch("/api/admin/revenue", { cache: "no-store" }),
        fetch("/api/admin/menu-items", { cache: "no-store" }),
        fetch("/api/admin/blocked-phones", { cache: "no-store" }),
        fetch("/api/admin/store-status", { cache: "no-store" }),
      ]);

      if (
        ordersRes.status === 401 ||
        revRes.status === 401 ||
        menuRes.status === 401 ||
        blockRes.status === 401 ||
        storeRes.status === 401
      ) {
        handleUnauthorized();
        return;
      }

      if (ordersRes.ok) {
        const d = await readJsonSafe<{ orders?: AdminOrder[] } | AdminOrder[]>(ordersRes);
        const list = Array.isArray(d) ? d : Array.isArray(d?.orders) ? d.orders : [];
        setOrders(list);
        syncNewOrderAlert(list);
      }

      if (revRes.ok) {
        const d = await readJsonSafe<{ summary?: RevenueSummary } & RevenueSummary>(revRes);
        setRevenue(d?.summary ?? d ?? null);
      }

      if (menuRes.ok) {
        const d = await readJsonSafe<{ categories?: CategoryRow[] }>(menuRes);
        const cats = Array.isArray(d?.categories) ? d.categories : [];
        setCategories(cats);
        const drafts: Record<number, string> = {};
        for (const cat of cats) {
          for (const item of cat.items ?? []) {
            drafts[item.id] = String(item.price);
          }
        }
        setPriceDrafts(drafts);
        if (cats.length > 0) {
          setNewItemCategoryId((prev) => (prev === "" ? cats[0].id : prev));
        }
      }

      if (blockRes.ok) {
        const d = await readJsonSafe<
          | {
              phones?: BlockedPhoneRow[];
              blockedPhones?: BlockedPhoneRow[];
              items?: BlockedPhoneRow[];
            }
          | BlockedPhoneRow[]
        >(blockRes);
        const list = Array.isArray(d)
          ? d
          : d?.blockedPhones ?? d?.phones ?? d?.items ?? [];
        setBlockedPhones(list);
      }

      if (storeRes.ok) {
        const d = await readJsonSafe<{
          store?: { orderingMode?: string; statusNote?: string | null };
          orderingMode?: string;
          statusNote?: string | null;
        }>(storeRes);
        const storeObj = d?.store ?? d;
        if (storeObj) {
          setOrderingMode(normalizeOrderingMode(storeObj.orderingMode));
          setStatusNote(storeObj.statusNote ?? "");
        }
      }
    } catch {
      setError("載入後台資料失敗，請稍後再試。");
    } finally {
      setLoading(false);
    }
  }, [handleUnauthorized, syncNewOrderAlert]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (active) void loadAll();
    }, 0);
    const poll = setInterval(() => {
      if (active) void loadAll();
    }, 15_000);
    return () => {
      active = false;
      clearTimeout(timer);
      clearInterval(poll);
    };
  }, [loadAll]);

  const activeOrders = useMemo(
    () => orders.filter((o) => o.status !== "COMPLETED" && o.status !== "CANCELLED"),
    [orders],
  );
  const historyOrders = useMemo(
    () => orders.filter((o) => o.status === "COMPLETED" || o.status === "CANCELLED"),
    [orders],
  );
  const totalMenuCount = useMemo(
    () => categories.reduce((sum, c) => sum + (c.items?.length ?? 0), 0),
    [categories],
  );
  const visibleCategories = useMemo(
    () =>
      categoryFilter === "ALL"
        ? categories
        : categories.filter((c) => c.id === categoryFilter),
    [categories, categoryFilter],
  );

  function handleAcknowledgeNewOrders() {
    setNewOrderAlert([]);
  }

  async function handleSaveStoreStatus(nextMode: OrderingMode) {
    setSavingStoreStatus(true);
    setStoreStatusMsg(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/store-status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderingMode: nextMode,
          statusNote: statusNote.trim() || null,
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await readJsonSafe<{
        error?: string;
        store?: { orderingMode?: string; statusNote?: string | null };
      }>(res);
      if (!res.ok) {
        setError(data?.error ?? `更新營業狀態失敗（HTTP ${res.status}）。`);
        return;
      }
      setOrderingMode(normalizeOrderingMode(data?.store?.orderingMode ?? nextMode));
      setStatusNote(data?.store?.statusNote ?? statusNote.trim());
      setStoreStatusMsg("已更新營業狀態。");
    } catch {
      setError("網路異常，更新營業狀態失敗。");
    } finally {
      setSavingStoreStatus(false);
    }
  }

  async function handleDeliveryConfirm(
    id: number | string,
    decision: "APPROVE_FREE" | "REJECT_MIN_NOT_MET",
  ) {
    setBusyId(`confirm-${id}`);
    setError(null);
    try {
      const res = await fetch(`/api/admin/orders/${id}/delivery-confirm`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setError(data?.error ?? `更新外送確認狀態失敗（HTTP ${res.status}）。`);
        return;
      }
      await loadAll();
    } catch {
      setError("網路異常，更新外送確認狀態失敗。");
    } finally {
      setBusyId(null);
    }
  }

  async function updateOrderStatus(id: number | string, status: string) {
    setBusyId(`order-${id}`);
    setError(null);
    try {
      const res = await fetch(`/api/admin/orders/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setError(data?.error ?? `更新訂單狀態失敗（HTTP ${res.status}）。`);
        return;
      }
      await loadAll();
    } catch {
      setError("網路異常，更新訂單狀態失敗。");
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkNoShow(order: AdminOrder) {
    setBusyId(`noshow-${order.id}`);
    setError(null);
    try {
      const res = await fetch("/api/admin/blocked-phones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: order.customerPhone,
          reason: `訂單 #${order.orderNumber ?? order.id} 棄單／未取餐`,
          incrementNoShow: true,
          activateThreshold: 2,
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setError(data?.error ?? `記錄棄單失敗（HTTP ${res.status}）。`);
        return;
      }
      await loadAll();
    } catch {
      setError("網路異常，記錄棄單失敗。");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateMenuItem(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInventoryMsg(null);

    const categoryId = Number(newItemCategoryId);
    const trimmedName = newItemName.trim();
    const price = Number(newItemPrice);

    if (!Number.isInteger(categoryId) || categoryId <= 0) {
      setError("請先選擇餐點分類。");
      return;
    }
    if (!trimmedName) {
      setError("請輸入餐點名稱。");
      return;
    }
    if (!Number.isInteger(price) || price < 0) {
      setError("價格必須為大於等於 0 的整數。");
      return;
    }

    setBusyId("create-menu-item");
    try {
      const res = await fetch("/api/admin/menu-items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId,
          name: trimmedName,
          price,
          isAvailable: newItemAvailable,
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setError(data?.error ?? `新增餐點失敗（HTTP ${res.status}）。`);
        return;
      }
      setNewItemName("");
      setNewItemPrice("");
      setNewItemAvailable(true);
      setInventoryMsg(`已新增「${trimmedName}」。`);
      await loadAll();
    } catch {
      setError("網路異常，新增餐點失敗。");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleAvailability(item: MenuItemRow) {
    setBusyId(`avail-${item.id}`);
    setError(null);
    try {
      const res = await fetch(`/api/admin/menu-items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isAvailable: !item.isAvailable }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setError(data?.error ?? `更新上下架狀態失敗（HTTP ${res.status}）。`);
        return;
      }
      await loadAll();
    } catch {
      setError("網路異常，更新上下架狀態失敗。");
    } finally {
      setBusyId(null);
    }
  }

  async function savePrice(item: MenuItemRow) {
    const nextPrice = Number(priceDrafts[item.id]);
    if (!Number.isInteger(nextPrice) || nextPrice < 0) {
      setError("請輸入有效的整數價格。");
      return;
    }
    setBusyId(`price-${item.id}`);
    setError(null);
    try {
      const res = await fetch(`/api/admin/menu-items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ price: nextPrice }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setError(data?.error ?? `更新價格失敗（HTTP ${res.status}）。`);
        return;
      }
      await loadAll();
    } catch {
      setError("網路異常，更新價格失敗。");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCleanup30Days() {
    setBusyId("cleanup");
    setCleanupMsg(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/orders/cleanup", { method: "POST" });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await readJsonSafe<{
        error?: string;
        deletedOrders?: number;
        deletedCount?: number;
      }>(res);
      if (!res.ok) {
        setCleanupMsg(data?.error ?? "清理失敗。");
        return;
      }
      const deleted = data?.deletedOrders ?? data?.deletedCount ?? 0;
      setCleanupMsg(`已清理 ${deleted} 筆 30 天前訂單。`);
      await loadAll();
    } catch {
      setCleanupMsg("網路異常，清理失敗。");
    } finally {
      setBusyId(null);
    }
  }

  async function handleBlockPhone(e: React.FormEvent) {
    e.preventDefault();
    if (!newPhone.trim()) return;
    setBusyId("block");
    setError(null);
    try {
      const res = await fetch("/api/admin/blocked-phones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: newPhone.trim(),
          reason: newReason.trim() || undefined,
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setError(data?.error ?? `封鎖電話失敗（HTTP ${res.status}）。`);
        return;
      }
      setNewPhone("");
      setNewReason("");
      await loadAll();
    } catch {
      setError("網路異常，封鎖電話失敗。");
    } finally {
      setBusyId(null);
    }
  }

  async function handleUnblockPhone(id: number | string) {
    setBusyId(`unblock-${id}`);
    setError(null);
    try {
      const res = await fetch(
        `/api/admin/blocked-phones?id=${encodeURIComponent(String(id))}`,
        { method: "DELETE" },
      );
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setError(data?.error ?? `解除封鎖失敗（HTTP ${res.status}）。`);
        return;
      }
      await loadAll();
    } catch {
      setError("網路異常，解除封鎖失敗。");
    } finally {
      setBusyId(null);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.push("/admin/login");
  }

  const modeBadgeLabel =
    orderingMode === "OPEN"
      ? "營業中"
      : orderingMode === "PAUSED"
        ? "暫不接單"
        : "休息中";

  const todayAmount = revenue?.todayAmount ?? revenue?.today ?? 0;
  const weekAmount = revenue?.weekAmount ?? revenue?.last7Days ?? 0;
  const monthAmount = revenue?.monthAmount ?? revenue?.last30Days ?? 0;

  return (
    <div className="min-h-screen bg-paper text-ink">
      {/* 新訂單提醒彈窗（需按確認才消失） */}
      {newOrderAlert.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-sm border-2 border-seal bg-paper p-6 shadow-2xl">
            <p className="text-xs font-semibold tracking-[0.2em] text-seal">
              NEW ORDER ALERT
            </p>
            <h2 className="font-serif-title mt-1 text-2xl font-bold text-ink">
              您有一張新訂單
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              新增 {newOrderAlert.length} 筆待處理訂單，請按確認後關閉此視窗。
            </p>

            <div className="mt-4 max-h-60 space-y-2 overflow-y-auto rounded-sm border border-line bg-paper-deep/70 p-3 text-sm">
              {newOrderAlert.map((o) => (
                <div
                  key={o.id}
                  className="flex items-center justify-between gap-2 border-b border-dashed border-line/70 pb-2 last:border-0 last:pb-0"
                >
                  <div>
                    <p className="font-bold text-ink">
                      #{o.orderNumber ?? o.id} ·{" "}
                      {o.type === "DELIVERY" ? "外送" : "自取"}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {o.customerName} · {o.customerPhone}
                    </p>
                  </div>
                  <span className="font-semibold text-seal">
                    {formatPrice(o.totalAmount)}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => playDingDongChime()}
              >
                再聽一次叮咚
              </Button>
              <Button
                type="button"
                variant="seal"
                size="sm"
                onClick={handleAcknowledgeNewOrders}
              >
                確認
              </Button>
            </div>
          </div>
        </div>
      )}

      <header className="border-b border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <div className="flex items-center gap-3.5">
            <img
              src="/logo.png"
              alt="富地食堂"
              className="h-12 w-12 shrink-0 rounded-full border border-line bg-paper-deep object-cover"
            />
            <div>
              <p className="text-xs tracking-[0.22em] text-ink-muted">ADMIN CONSOLE</p>
              <h1 className="font-serif-title mt-0.5 text-2xl font-bold tracking-[0.08em]">
                富地食堂管理後台
              </h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-sm border border-line bg-paper-deep px-2.5 py-1 text-xs text-ink">
              目前狀態：{modeBadgeLabel}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSoundEnabled((prev) => {
                  const next = !prev;
                  if (next) playDingDongChime();
                  return next;
                });
              }}
            >
              {soundEnabled ? "音效：開啟" : "音效：靜音"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading || busyId !== null}
              onClick={() => {
                playDingDongChime();
                void loadAll();
              }}
            >
              重新整理
            </Button>
            <Button type="button" variant="seal" size="sm" onClick={() => void handleLogout()}>
              登出
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        {usingDefaultPasscode && (
          <div className="rounded-sm border border-seal/40 bg-paper-deep px-4 py-2.5 text-xs text-seal">
            提醒：目前使用預設後台通關碼，正式上線前請務必設定自訂的 <code>ADMIN_PASSCODE</code>。
          </div>
        )}

        {error && (
          <div className="rounded-sm border border-seal/40 bg-[#fff6f5] px-4 py-3 text-sm text-seal">
            {error}
          </div>
        )}

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs tracking-[0.2em] text-ink-muted">STORE STATUS</p>
                <h2 className="font-serif-title mt-0.5 text-lg font-bold">營業狀態操控</h2>
              </div>
              {storeStatusMsg && (
                <span className="text-xs text-ink-muted">{storeStatusMsg}</span>
              )}
            </div>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={orderingMode === "OPEN" ? "seal" : "outline"}
              disabled={savingStoreStatus}
              onClick={() => void handleSaveStoreStatus("OPEN")}
            >
              營業中
            </Button>
            <Button
              type="button"
              size="sm"
              variant={orderingMode === "PAUSED" ? "seal" : "outline"}
              disabled={savingStoreStatus}
              onClick={() => void handleSaveStoreStatus("PAUSED")}
            >
              暫不接單
            </Button>
            <Button
              type="button"
              size="sm"
              variant={orderingMode === "CLOSED" ? "seal" : "outline"}
              disabled={savingStoreStatus}
              onClick={() => void handleSaveStoreStatus("CLOSED")}
            >
              休息中
            </Button>
            <div className="w-64">
              <Input
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                placeholder="公告原因（例：晚餐已售完）"
              />
            </div>
          </CardContent>
        </Card>

        <nav className="flex flex-wrap gap-2">
          {(
            [
              ["orders", `即時訂單 (${activeOrders.length})`],
              ["inventory", `庫存管理 (${totalMenuCount})`],
              ["revenue", "營業額"],
              ["history", `歷史訂單 (${historyOrders.length})`],
            ] as [TabKey, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`rounded-sm px-4 py-2 text-xs font-medium transition ${
                activeTab === key
                  ? "bg-seal text-white"
                  : "border border-line bg-paper-deep/60 text-ink hover:bg-paper-deep"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {loading && orders.length === 0 && categories.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-ink-muted">
              載入後台資料中...
            </CardContent>
          </Card>
        ) : activeTab === "orders" ? (
          <section className="space-y-6">
            <div className="space-y-3">
              <h2 className="font-serif-title text-lg font-bold tracking-[0.06em]">
                即時訂單
              </h2>
              {activeOrders.length === 0 ? (
                <Card>
                  <CardContent className="py-8 text-center text-sm text-ink-muted">
                    目前沒有進行中的訂單。
                  </CardContent>
                </Card>
              ) : (
                activeOrders.map((order) => {
                  const nextStatuses =
                    NEXT_STATUSES_BY_TYPE[order.type]?.[order.status] ?? [];
                  const isExpanded = expandedOrderId === order.id;
                  const needsOutsideDeliveryConfirm = Boolean(
                    order.note?.includes(OUTSIDE_BEIGANG_PENDING_TAG),
                  );

                  return (
                    <Card key={order.id}>
                      <CardHeader>
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() =>
                            setExpandedOrderId((prev) =>
                              prev === order.id ? null : order.id,
                            )
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setExpandedOrderId((prev) =>
                                prev === order.id ? null : order.id,
                              );
                            }
                          }}
                          className="flex cursor-pointer flex-wrap items-center justify-between gap-2"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-serif-title font-bold">
                              #{order.orderNumber ?? order.id}
                            </span>
                            <span className="rounded-sm bg-paper-deep px-2 py-0.5 text-xs text-ink">
                              {ORDER_STATUS_LABEL[order.status] ?? order.status}
                            </span>
                            <span className="text-xs text-ink-muted">
                              {order.type === "DELIVERY" ? "外送" : "自取"} ·{" "}
                              {order.customerName} · {order.customerPhone}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-sm font-semibold text-seal">
                              {formatPrice(order.totalAmount)}
                            </span>
                            <span className="text-xs text-ink-muted underline underline-offset-2">
                              {isExpanded ? "收合更多 ▲" : "更多資訊 ▼"}
                            </span>
                          </div>
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-3">
                        <div className="space-y-1.5 rounded-sm border border-line bg-paper-deep/60 p-3 text-xs text-ink">
                          <p>
                            <span className="text-ink-muted">下單時間：</span>
                            {formatDateTime(order.createdAt)}
                          </p>
                          {order.type === "DELIVERY" ? (
                            <p>
                              <span className="text-ink-muted">外送地址：</span>
                              <span className="font-medium">
                                {order.deliveryAddress || "未填寫"}
                              </span>
                            </p>
                          ) : (
                            <p>
                              <span className="text-ink-muted">希望取餐時間：</span>
                              <span className="font-medium">
                                {order.pickupTime || "未填寫"}
                              </span>
                            </p>
                          )}
                          <p>
                            <span className="text-ink-muted">金額明細：</span>
                            小計 {formatPrice(order.subtotal)} ＋ 運費{" "}
                            {formatPrice(order.deliveryFee)} ＝{" "}
                            <span className="font-semibold text-seal">
                              {formatPrice(order.totalAmount)}
                            </span>
                          </p>
                          {order.note && (
                            <p className="text-seal">
                              <span className="text-ink-muted">備註／提醒：</span>
                              {order.note}
                            </p>
                          )}
                          {isExpanded && (
                            <p>
                              <span className="text-ink-muted">LINE 通知：</span>
                              {order.lineUserId
                                ? `已綁定（${order.lineUserId}）`
                                : "未綁定"}
                            </p>
                          )}
                        </div>

                        {needsOutsideDeliveryConfirm && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-amber-400/70 bg-amber-50 p-3">
                            <p className="text-xs font-medium text-amber-950">
                              北港鎮外訂單，請老闆確認是否接單外送：
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="button"
                                variant="seal"
                                size="sm"
                                disabled={busyId !== null}
                                onClick={() =>
                                  void handleDeliveryConfirm(order.id, "APPROVE_FREE")
                                }
                              >
                                可外送無須額外外送費
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={busyId !== null}
                                onClick={() =>
                                  void handleDeliveryConfirm(
                                    order.id,
                                    "REJECT_MIN_NOT_MET",
                                  )
                                }
                              >
                                金額未達外送標準
                              </Button>
                            </div>
                          </div>
                        )}

                        <ul className="space-y-1 text-sm text-ink">
                          {order.items.map((it) => (
                            <li key={it.id}>
                              {getOrderItemName(it)} × {it.quantity}（
                              {formatPrice(getOrderItemPrice(it))}）
                            </li>
                          ))}
                        </ul>

                        <div className="flex flex-wrap gap-2">
                          {nextStatuses.map((next) => (
                            <Button
                              key={next}
                              type="button"
                              variant={next === "CANCELLED" ? "ghost" : "seal"}
                              size="sm"
                              disabled={busyId !== null}
                              onClick={() => void updateOrderStatus(order.id, next)}
                            >
                              改為 {ORDER_STATUS_LABEL[next] ?? next}
                            </Button>
                          ))}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busyId !== null}
                            onClick={() => void handleMarkNoShow(order)}
                          >
                            記棄單一次
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })
              )}
            </div>

            <Card>
              <CardHeader>
                <h3 className="font-serif-title text-base font-bold tracking-[0.06em]">
                  棄單電話黑名單
                </h3>
              </CardHeader>
              <CardContent className="space-y-4">
                <form
                  onSubmit={(e) => void handleBlockPhone(e)}
                  className="flex flex-wrap gap-2"
                >
                  <div className="w-44">
                    <Input
                      value={newPhone}
                      onChange={(e) => setNewPhone(e.target.value)}
                      placeholder="電話號碼"
                    />
                  </div>
                  <div className="min-w-[180px] flex-1">
                    <Input
                      value={newReason}
                      onChange={(e) => setNewReason(e.target.value)}
                      placeholder="備註原因（選填）"
                    />
                  </div>
                  <Button type="submit" variant="seal" size="sm" disabled={busyId !== null}>
                    加入黑名單
                  </Button>
                </form>
                <div className="divide-y divide-dashed divide-line/80 text-sm">
                  {blockedPhones.length === 0 ? (
                    <p className="py-2 text-xs text-ink-muted">目前沒有封鎖中的電話。</p>
                  ) : (
                    blockedPhones.map((b) => (
                      <div key={b.id} className="flex items-center justify-between py-2">
                        <span>
                          {b.phone}
                          {typeof b.noShowCount === "number"
                            ? `（棄單 ${b.noShowCount} 次）`
                            : ""}
                          {b.reason ? ` — ${b.reason}` : ""}
                        </span>
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleUnblockPhone(b.id)}
                          className="text-xs text-seal underline underline-offset-2"
                        >
                          解除封鎖
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </section>
        ) : activeTab === "inventory" ? (
          <section className="space-y-5">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-serif-title text-base font-bold tracking-[0.06em]">
                    新增餐點
                  </h2>
                  {inventoryMsg && (
                    <span className="text-xs text-ink-muted">{inventoryMsg}</span>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={(e) => void handleCreateMenuItem(e)}
                  className="flex flex-wrap items-center gap-2"
                >
                  <select
                    value={newItemCategoryId}
                    onChange={(e) => setNewItemCategoryId(Number(e.target.value))}
                    className="h-9 rounded-sm border border-line bg-paper px-3 text-sm text-ink"
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                  <div className="w-56">
                    <Input
                      value={newItemName}
                      onChange={(e) => setNewItemName(e.target.value)}
                      placeholder="餐點名稱（例：泡菜豬肉丼）"
                    />
                  </div>
                  <div className="w-32">
                    <Input
                      type="number"
                      value={newItemPrice}
                      onChange={(e) => setNewItemPrice(e.target.value)}
                      placeholder="價格（例：130）"
                    />
                  </div>
                  <label className="flex items-center gap-1.5 text-xs text-ink">
                    <input
                      type="checkbox"
                      checked={newItemAvailable}
                      onChange={(e) => setNewItemAvailable(e.target.checked)}
                    />
                    立即供應
                  </label>
                  <Button type="submit" variant="seal" size="sm" disabled={busyId !== null}>
                    新增餐點
                  </Button>
                </form>
              </CardContent>
            </Card>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setCategoryFilter("ALL")}
                className={`rounded-sm px-3 py-1.5 text-xs font-medium ${
                  categoryFilter === "ALL"
                    ? "bg-ink text-paper"
                    : "border border-line bg-paper text-ink-muted hover:text-ink"
                }`}
              >
                全部分類
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`rounded-sm px-3 py-1.5 text-xs font-medium ${
                    categoryFilter === cat.id
                      ? "bg-ink text-paper"
                      : "border border-line bg-paper text-ink-muted hover:text-ink"
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>

            {visibleCategories.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center text-sm text-ink-muted">
                  找不到餐點庫存資料。
                </CardContent>
              </Card>
            ) : (
              visibleCategories.map((cat) => (
                <div key={cat.id} className="space-y-3">
                  <div className="flex items-baseline justify-between border-b border-line pb-2">
                    <h2 className="font-serif-title text-lg font-bold tracking-[0.06em]">
                      {cat.name}
                    </h2>
                    <span className="text-xs text-ink-muted">{cat.items.length} 品</span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {cat.items.map((item) => (
                      <Card key={item.id}>
                        <CardContent className="space-y-3 py-4">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-medium text-ink">{item.name}</p>
                              <p className="mt-0.5 text-xs font-semibold text-seal">
                                {formatPrice(item.price)}
                              </p>
                            </div>
                            <span
                              className={`rounded-sm px-2 py-0.5 text-xs ${
                                item.isAvailable
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-paper-deep text-ink-muted"
                              }`}
                            >
                              {item.isAvailable ? "供應中" : "已售完"}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="w-24">
                              <Input
                                type="number"
                                value={priceDrafts[item.id] ?? String(item.price)}
                                onChange={(e) =>
                                  setPriceDrafts((prev) => ({
                                    ...prev,
                                    [item.id]: e.target.value,
                                  }))
                                }
                              />
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busyId !== null}
                              onClick={() => void savePrice(item)}
                            >
                              存價
                            </Button>
                            <Button
                              type="button"
                              variant={item.isAvailable ? "ghost" : "seal"}
                              size="sm"
                              disabled={busyId !== null}
                              onClick={() => void toggleAvailability(item)}
                            >
                              {item.isAvailable ? "售完" : "上架"}
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
              ))
            )}
          </section>
        ) : activeTab === "revenue" ? (
          <section className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardContent className="py-5">
                <p className="text-xs tracking-[0.14em] text-ink-muted">今日營業額</p>
                <p className="font-serif-title mt-2 text-2xl font-bold text-seal">
                  {formatPrice(todayAmount)}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {revenue?.todayCount ?? 0} 筆
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="py-5">
                <p className="text-xs tracking-[0.14em] text-ink-muted">近 7 天營業額</p>
                <p className="font-serif-title mt-2 text-2xl font-bold text-seal">
                  {formatPrice(weekAmount)}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {revenue?.weekCount ?? 0} 筆
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="py-5">
                <p className="text-xs tracking-[0.14em] text-ink-muted">近 30 天營業額</p>
                <p className="font-serif-title mt-2 text-2xl font-bold text-seal">
                  {formatPrice(monthAmount)}
                </p>
                <p className="mt-2 text-xs text-ink-muted">
                  自取 {revenue?.pickupCount ?? 0} 單 · 外送 {revenue?.deliveryCount ?? 0} 單 · 共{" "}
                  {revenue?.orderCount30Days ?? revenue?.monthCount ?? 0} 單
                </p>
              </CardContent>
            </Card>
          </section>
        ) : (
          <section className="space-y-4">
            <Card>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div>
                  <h2 className="font-serif-title text-base font-bold tracking-[0.06em]">
                    歷史訂單與清理
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    清理 30 天前的歷史訂單以釋放資料庫空間
                  </p>
                </div>
                <Button
                  type="button"
                  variant="seal"
                  size="sm"
                  disabled={busyId !== null}
                  onClick={() => void handleCleanup30Days()}
                >
                  清理 30 天前訂單
                </Button>
              </CardContent>
            </Card>

            {cleanupMsg && (
              <div className="rounded-sm border border-line bg-paper-deep/60 px-4 py-3 text-sm text-ink">
                {cleanupMsg}
              </div>
            )}

            <div className="space-y-2">
              {historyOrders.length === 0 ? (
                <Card>
                  <CardContent className="py-8 text-center text-sm text-ink-muted">
                    目前沒有歷史訂單。
                  </CardContent>
                </Card>
              ) : (
                historyOrders.map((order) => (
                  <Card key={order.id}>
                    <CardContent className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-serif-title font-bold">
                          #{order.orderNumber ?? order.id}
                        </span>
                        <span className="rounded-sm bg-paper-deep px-2 py-0.5 text-xs text-ink-muted">
                          {ORDER_STATUS_LABEL[order.status] ?? order.status}
                        </span>
                        <span className="text-xs text-ink-muted">
                          {order.customerName} · {order.customerPhone}
                        </span>
                      </div>
                      <span className="font-semibold text-seal">
                        {formatPrice(order.totalAmount)}
                      </span>
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}