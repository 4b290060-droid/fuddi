"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  getCartCount,
  getCartSubtotal,
  useCartStore,
} from "@/store/cart-store";
import { getBusinessHoursStatus } from "@/lib/business-hours";
import { formatPrice } from "@/lib/pricing";
import {
  getAvailableTimeSlots,
  getUpcomingDateOptions,
} from "@/lib/pickup-slots";

const DELIVERY_MIN_SUBTOTAL = 300;
const DELIVERY_FEE = 0;
const RECENT_ORDERS_STORAGE_KEY = "fuddi_recent_orders_v1";
const RECENT_ORDERS_EVENT = "fuddi_recent_orders_updated";
const MAX_RECENT_ORDERS = 10;

type MenuItemDTO = {
  id: number;
  name: string;
  price: number;
  isAvailable: boolean;
  categoryId?: number;
  description?: string | null;
  imageUrl?: string | null;
};

type CategoryDTO = {
  id: number;
  name: string;
  items: MenuItemDTO[];
};

type StoreConfigDTO = {
  name: string;
  address: string;
  phone: string;
  businessHours: string;
  deliveryFee: number;
  orderingMode?: string;
  statusNote?: string | null;
};

type MenuPageProps = {
  store: StoreConfigDTO;
  categories: CategoryDTO[];
};

type CreatedOrderResponse = {
  order: {
    id: number;
    type: "PICKUP" | "DELIVERY";
    status: string;
    subtotal: number;
    deliveryFee: number;
    totalAmount: number;
  };
  summary: string;
  notification?: {
    linePush?: {
      attempted: boolean;
      delivered: boolean;
      reason?: string;
    };
  };
};

type RecentOrderRecord = {
  id: number;
  type: "PICKUP" | "DELIVERY";
  status: string;
  totalAmount: number;
  createdAt: string;
};

const ORDER_STATUS_LABEL: Record<string, string> = {
  PENDING: "待處理",
  PREPARING: "製作中",
  READY: "可取餐",
  OUT_FOR_DELIVERY: "外送中",
  COMPLETED: "已完成",
  CANCELLED: "已取消",
};

function readRecentOrders(): RecentOrderRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_ORDERS_STORAGE_KEY);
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

function writeRecentOrder(record: RecentOrderRecord): void {
  if (typeof window === "undefined") return;
  try {
    const current = readRecentOrders().filter((item) => item.id !== record.id);
    const next = [record, ...current].slice(0, MAX_RECENT_ORDERS);
    window.localStorage.setItem(RECENT_ORDERS_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(RECENT_ORDERS_EVENT));
  } catch {
    // 忽略無痕模式或容量限制錯誤
  }
}

function subscribeRecentOrders(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  const handler = (e: Event) => {
    if (
      e instanceof StorageEvent &&
      e.key &&
      e.key !== RECENT_ORDERS_STORAGE_KEY
    ) {
      return;
    }
    onStoreChange();
  };
  window.addEventListener("storage", handler);
  window.addEventListener(RECENT_ORDERS_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(RECENT_ORDERS_EVENT, handler);
  };
}

let cachedRecentRaw: string | null = null;
let cachedRecentSnapshot: RecentOrderRecord[] = [];

function getRecentOrdersSnapshot(): RecentOrderRecord[] {
  if (typeof window === "undefined") return cachedRecentSnapshot;
  const raw = window.localStorage.getItem(RECENT_ORDERS_STORAGE_KEY);
  if (raw === cachedRecentRaw) return cachedRecentSnapshot;
  cachedRecentRaw = raw;
  cachedRecentSnapshot = readRecentOrders();
  return cachedRecentSnapshot;
}

const SERVER_RECENT_ORDERS_SNAPSHOT: RecentOrderRecord[] = [];
function getServerRecentOrdersSnapshot(): RecentOrderRecord[] {
  return SERVER_RECENT_ORDERS_SNAPSHOT;
}

declare global {
  interface Window {
    liff?: {
      init: (args: { liffId: string }) => Promise<void>;
      isLoggedIn: () => boolean;
      login: () => void;
      getProfile: () => Promise<{ userId: string; displayName?: string }>;
    };
  }
}

export function MenuPage({ store, categories }: MenuPageProps) {
  const router = useRouter();
  const orderType = useCartStore((s) => s.orderType);
  const items = useCartStore((s) => s.items);
  const setOrderType = useCartStore((s) => s.setOrderType);
  const addItem = useCartStore((s) => s.addItem);
  const increment = useCartStore((s) => s.increment);
  const decrement = useCartStore((s) => s.decrement);
  const removeItem = useCartStore((s) => s.removeItem);
  const clear = useCartStore((s) => s.clear);

  const recentOrders = useSyncExternalStore(
    subscribeRecentOrders,
    getRecentOrdersSnapshot,
    getServerRecentOrdersSnapshot,
  );

  const [activeCategoryId, setActiveCategoryId] = useState<number | "ALL">("ALL");
  const [search, setSearch] = useState("");
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [isMyOrdersOpen, setIsMyOrdersOpen] = useState(false);
  const [lookupOrderId, setLookupOrderId] = useState("");

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [note, setNote] = useState("");
  const [lineUserId, setLineUserId] = useState<string | null>(null);
  const [liffStatus, setLiffStatus] = useState<"idle" | "ready" | "fallback">("idle");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<CreatedOrderResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState<Date | null>(null);

  const referenceNow = useMemo(() => now ?? new Date(), [now]);
  const dateOptions = useMemo(
    () => getUpcomingDateOptions(7, referenceNow),
    [referenceNow],
  );
  const [pickupDate, setPickupDate] = useState<string>(
    () => getUpcomingDateOptions(7)[0]?.value ?? "",
  );
  const availableSlots = useMemo(
    () => getAvailableTimeSlots(pickupDate, referenceNow),
    [pickupDate, referenceNow],
  );
  const [selectedSlot, setSelectedSlot] = useState<string>("");
  const effectiveSlot =
    selectedSlot && availableSlots.includes(selectedSlot)
      ? selectedSlot
      : (availableSlots[0] ?? "");

  useEffect(() => {
    let cancelled = false;
    let intervalId: ReturnType<typeof setInterval> | undefined;

    const params = new URLSearchParams(window.location.search);
    const idFromQuery = params.get("lineUserId")?.trim();

    const msToNextMinute = 60_000 - (Date.now() % 60_000);
    const timeoutId = setTimeout(() => {
      if (cancelled) return;
      setNow(new Date());
      intervalId = setInterval(() => {
        if (!cancelled) setNow(new Date());
      }, 60_000);
    }, msToNextMinute);

    (async () => {
      const liffId = process.env.NEXT_PUBLIC_LIFF_ID?.trim();
      if (!liffId || !window.liff) {
        if (!cancelled) {
          if (idFromQuery) setLineUserId(idFromQuery);
          setLiffStatus("fallback");
        }
        return;
      }

      try {
        await window.liff.init({ liffId });
        if (window.liff.isLoggedIn()) {
          const profile = await window.liff.getProfile();
          if (!cancelled) {
            setLineUserId(profile.userId || idFromQuery || null);
            setLiffStatus("ready");
          }
        } else if (!cancelled) {
          if (idFromQuery) setLineUserId(idFromQuery);
          setLiffStatus("ready");
        }
      } catch {
        if (!cancelled) {
          if (idFromQuery) setLineUserId(idFromQuery);
          setLiffStatus("fallback");
        }
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
      if (intervalId) clearInterval(intervalId);
    };
  }, []);

  const subtotal = getCartSubtotal(items);
  const cartCount = getCartCount(items);
  const deliveryFee = DELIVERY_FEE;
  const total = subtotal;
  const isDeliveryBelowMin =
    orderType === "DELIVERY" && subtotal < DELIVERY_MIN_SUBTOTAL;
  const remainingForDelivery = Math.max(0, DELIVERY_MIN_SUBTOTAL - subtotal);

  const orderingMode = store.orderingMode ?? "OPEN";
  const isOrderingClosed = orderingMode !== "OPEN";

  const businessStatus = useMemo(
    () => getBusinessHoursStatus(referenceNow),
    [referenceNow],
  );
  const statusLabel =
    orderingMode === "PAUSED"
      ? "暫不接單"
      : orderingMode === "CLOSED"
        ? "休息中"
        : businessStatus.label;

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories
      .filter((c) => activeCategoryId === "ALL" || c.id === activeCategoryId)
      .map((c) => ({
        ...c,
        items: c.items.filter((item) => !q || item.name.toLowerCase().includes(q)),
      }))
      .filter((c) => c.items.length > 0);
  }, [categories, activeCategoryId, search]);

  function handleOpenConfirm(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCopied(false);

    if (isOrderingClosed) {
      setError(
        orderingMode === "PAUSED"
          ? "店家目前暫不接單，請稍後再試。"
          : "店家目前休息中，暫停受理訂單。",
      );
      return;
    }

    if (items.length === 0) {
      setError("請先選擇至少一項餐點。");
      return;
    }

    if (orderType === "DELIVERY" && subtotal < DELIVERY_MIN_SUBTOTAL) {
      setError(
        `北港鎮外送需滿 NT$${DELIVERY_MIN_SUBTOTAL}（目前小計 NT$${subtotal}，還差 NT$${remainingForDelivery}）。`,
      );
      return;
    }

    if (!pickupDate || !effectiveSlot) {
      setError("請選擇有效的預約日期與 15 分鐘時段（需從現在起算至少 15 分鐘）。");
      return;
    }

    setIsConfirmModalOpen(true);
  }

  async function submitOrder() {
    setError(null);
    const scheduledTime = `${pickupDate} ${effectiveSlot}`;

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: orderType,
          customerName,
          customerPhone,
          deliveryAddress: orderType === "DELIVERY" ? deliveryAddress : undefined,
          pickupTime: scheduledTime,
          note: note || undefined,
          lineUserId: lineUserId || undefined,
          items: items.map((i) => ({
            menuItemId: i.menuItemId,
            quantity: i.quantity,
          })),
        }),
      });

      const data = (await res.json()) as CreatedOrderResponse & { error?: string };
      if (!res.ok) {
        setError(data.error || "建立訂單失敗，請稍後再試。");
        setIsConfirmModalOpen(false);
        return;
      }

      writeRecentOrder({
        id: data.order.id,
        type: data.order.type,
        status: data.order.status,
        totalAmount: data.order.totalAmount,
        createdAt: new Date().toISOString(),
      });

      setCreatedOrder(data);
      setIsConfirmModalOpen(false);
      setIsCartOpen(false);
      clear();
    } catch {
      setError("網路連線異常，請稍後再試。");
      setIsConfirmModalOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCopySummary() {
    if (!createdOrder?.summary) return;
    try {
      await navigator.clipboard.writeText(createdOrder.summary);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function handleLookupSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = lookupOrderId.replace(/[^\d]/g, "");
    if (!cleaned) return;
    setIsMyOrdersOpen(false);
    router.push(`/orders/${cleaned}`);
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="border-b border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <div className="flex items-center gap-3.5">
            <img
              src="/logo.png"
              alt={store.name}
              className="h-14 w-14 shrink-0 rounded-full border border-line bg-paper-deep object-cover"
            />
            <div>
              <p className="text-xs tracking-[0.22em] text-ink-muted">
                BEIGANG · MENU &amp; ORDER
              </p>
              <h1 className="font-serif-title mt-1 text-2xl font-bold tracking-[0.08em] sm:text-3xl">
                {store.name}
              </h1>
              <p className="mt-1 text-xs text-ink-muted">
                {store.address} · {store.phone}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                {store.businessHours} ·{" "}
                <span
                  className={
                    !isOrderingClosed && businessStatus.isOpen
                      ? "text-emerald-700"
                      : "text-seal"
                  }
                >
                  {statusLabel}
                </span>
                {store.statusNote ? ` · ${store.statusNote}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsMyOrdersOpen(true)}
              className="inline-flex items-center gap-2 rounded-sm border border-line bg-paper px-3 py-2 text-xs font-medium text-ink hover:bg-paper-deep"
            >
              <span>我的訂單</span>
              {recentOrders.length > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-ink px-1.5 text-[11px] font-bold text-paper tabular-nums">
                  {recentOrders.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="inline-flex items-center gap-2 rounded-sm border border-line bg-paper-deep px-3 py-2 text-xs font-medium text-ink hover:bg-paper"
            >
              <span>購物車</span>
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-seal px-1.5 text-[11px] font-bold text-white tabular-nums">
                {cartCount}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        {createdOrder && (
          <Card className="mb-6 border-seal/40 bg-[#fffaf8]">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs tracking-[0.18em] text-seal">ORDER CONFIRMED</p>
                  <h2 className="font-serif-title mt-1 text-xl font-bold">
                    訂單已建立（#{createdOrder.order.id}）
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <Link href={`/orders/${createdOrder.order.id}`}>
                    <Button type="button" variant="seal" size="sm">
                      追蹤訂單進度
                    </Button>
                  </Link>
                  <Button type="button" variant="outline" size="sm" onClick={handleCopySummary}>
                    {copied ? "已複製明細" : "複製訂單明細"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setCreatedOrder(null)}
                  >
                    關閉
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <pre className="whitespace-pre-wrap rounded-sm border border-line bg-paper p-3 text-xs leading-6 text-ink">
                {createdOrder.summary}
              </pre>
              {createdOrder.notification?.linePush && (
                <p className="mt-2 text-xs text-ink-muted">
                  LINE 推播狀態：
                  {createdOrder.notification.linePush.delivered
                    ? "已送出"
                    : createdOrder.notification.linePush.reason || "未啟用或未綁定"}
                </p>
              )}
            </CardContent>
          </Card>
        )}

        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-sm border border-line bg-paper-deep/60 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-ink-muted">取餐方式：</span>
            <button
              type="button"
              onClick={() => setOrderType("PICKUP")}
              className={`rounded-sm px-3 py-1.5 text-xs font-medium transition ${
                orderType === "PICKUP"
                  ? "bg-seal text-white"
                  : "border border-line bg-paper text-ink hover:bg-paper-deep"
              }`}
            >
              自取（免運）
            </button>
            <button
              type="button"
              onClick={() => setOrderType("DELIVERY")}
              className={`rounded-sm px-3 py-1.5 text-xs font-medium transition ${
                orderType === "DELIVERY"
                  ? "bg-seal text-white"
                  : "border border-line bg-paper text-ink hover:bg-paper-deep"
              }`}
            >
              北港外送（滿 NT$300 免運）
            </button>
          </div>

          <div className="w-full sm:w-64">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜尋餐點名稱..."
              aria-label="搜尋餐點名稱"
            />
          </div>
        </div>

        <div className="mb-6 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveCategoryId("ALL")}
            className={`rounded-sm px-3 py-1.5 text-xs font-medium ${
              activeCategoryId === "ALL"
                ? "bg-ink text-paper"
                : "border border-line bg-paper text-ink-muted hover:text-ink"
            }`}
          >
            全部餐點
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategoryId(cat.id)}
              className={`rounded-sm px-3 py-1.5 text-xs font-medium ${
                activeCategoryId === cat.id
                  ? "bg-ink text-paper"
                  : "border border-line bg-paper text-ink-muted hover:text-ink"
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        <section className="space-y-8">
          {filteredCategories.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-ink-muted">
                找不到符合條件的餐點。
              </CardContent>
            </Card>
          ) : (
            filteredCategories.map((category) => (
              <div key={category.id}>
                <div className="mb-3 flex items-baseline justify-between border-b border-line pb-2">
                  <h2 className="font-serif-title text-xl font-bold tracking-[0.06em]">
                    {category.name}
                  </h2>
                  <span className="text-xs text-ink-muted">{category.items.length} 品</span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {category.items.map((item) => {
                    const cartItem = items.find((i) => i.menuItemId === item.id);
                    return (
                      <Card key={item.id} className="flex flex-col justify-between">
                        <CardContent className="flex items-center justify-between gap-3 py-4">
                          <div className="flex min-w-0 items-center gap-3">
                            {item.imageUrl && (
                              <img
                                src={item.imageUrl}
                                alt={item.name}
                                onError={(e) => {
                                  const el = e.currentTarget;
                                  if (el.dataset.fallbackApplied) return;
                                  el.dataset.fallbackApplied = "1";
                                  el.src = "/logo.png";
                                }}
                                className="h-16 w-16 shrink-0 rounded-sm border border-line bg-paper-deep object-cover"
                              />
                            )}
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-ink">{item.name}</p>
                              <p className="mt-1 text-sm font-semibold text-seal">
                                {formatPrice(item.price)}
                              </p>
                            </div>
                          </div>

                          {!item.isAvailable ? (
                            <span className="rounded-sm bg-paper-deep px-2.5 py-1 text-xs text-ink-muted">
                              已售完
                            </span>
                          ) : cartItem ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => decrement(item.id)}
                                className="h-8 w-8 rounded-sm border border-line text-sm"
                                aria-label={`減少 ${item.name}`}
                              >
                                −
                              </button>
                              <span className="w-6 text-center text-sm font-medium tabular-nums">
                                {cartItem.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => increment(item.id)}
                                className="h-8 w-8 rounded-sm border border-seal bg-seal text-sm text-white"
                                aria-label={`增加 ${item.name}`}
                              >
                                +
                              </button>
                            </div>
                          ) : (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                addItem({
                                  menuItemId: item.id,
                                  name: item.name,
                                  price: item.price,
                                })
                              }
                            >
                              加入
                            </Button>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </section>
      </main>

      <button
        type="button"
        onClick={() => setIsCartOpen(true)}
        aria-label={`開啟購物車，目前共 ${cartCount} 件`}
        className="fixed bottom-5 right-5 z-40 flex items-center gap-2.5 rounded-full bg-seal px-5 py-3.5 text-sm font-medium text-white shadow-lg transition hover:opacity-95"
      >
        <span>購物車</span>
        <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-amber-300 px-1.5 text-xs font-bold text-ink tabular-nums">
          {cartCount}
        </span>
        <span className="text-xs opacity-90">{formatPrice(total)}</span>
      </button>

      {isCartOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40"
          onClick={() => setIsCartOpen(false)}
        >
          <div
            className="flex h-full w-full max-w-md flex-col bg-paper shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div className="flex items-center gap-2.5">
                <img
                  src="/logo.png"
                  alt={store.name}
                  className="h-9 w-9 shrink-0 rounded-full border border-line bg-paper-deep object-cover"
                />
                <div>
                  <p className="text-xs tracking-[0.2em] text-ink-muted">YOUR ORDER</p>
                  <h2 className="font-serif-title mt-0.5 text-xl font-bold">
                    購物車 / 結帳
                  </h2>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-sm bg-paper-deep px-2.5 py-1 text-xs text-ink-muted">
                  {orderType === "PICKUP" ? "自取" : "外送"} / {cartCount} 件
                </span>
                <button
                  type="button"
                  onClick={() => setIsCartOpen(false)}
                  className="rounded-sm border border-line px-2.5 py-1 text-xs text-ink hover:bg-paper-deep"
                >
                  關閉
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {items.length === 0 ? (
                <p className="py-10 text-center text-sm leading-7 text-ink-muted">
                  尚未選擇餐點。
                  <br />
                  關閉後從菜單點「加入」開始點餐。
                </p>
              ) : (
                <div className="space-y-3">
                  {items.map((item) => (
                    <div
                      key={item.menuItemId}
                      className="flex items-center justify-between gap-3 border-b border-dashed border-line/80 pb-3 last:border-0"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink">{item.name}</p>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {formatPrice(item.price)} × {item.quantity}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => decrement(item.menuItemId)}
                          className="h-7 w-7 rounded-sm border border-line text-sm"
                        >
                          −
                        </button>
                        <span className="w-6 text-center text-sm tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => increment(item.menuItemId)}
                          className="h-7 w-7 rounded-sm border border-seal bg-seal text-sm text-white"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          onClick={() => removeItem(item.menuItemId)}
                          className="ml-1 text-xs text-ink-muted underline underline-offset-2 hover:text-seal"
                        >
                          移除
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-5 border-t border-line pt-4 text-sm">
                <div className="flex justify-between py-1 text-ink-muted">
                  <span>餐點小計</span>
                  <span>{formatPrice(subtotal)}</span>
                </div>
                <div className="flex justify-between py-1 text-ink-muted">
                  <span>運費{orderType === "DELIVERY" ? "（北港外送）" : "（自取）"}</span>
                  <span>{formatPrice(deliveryFee)}</span>
                </div>
                <div className="mt-2 flex justify-between border-t border-line pt-3 text-base font-semibold text-ink">
                  <span>總計</span>
                  <span className="text-seal">{formatPrice(total)}</span>
                </div>
                <p className="mt-2 text-xs text-ink-muted">
                  * 北港鎮滿 NT$300 免外送費（運費 NT$0）；自取運費 NT$0。
                </p>
                {isDeliveryBelowMin && (
                  <p className="mt-2 rounded-sm border border-amber-400/60 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    北港鎮外送需滿 NT${DELIVERY_MIN_SUBTOTAL}，還差 NT${remainingForDelivery}。
                  </p>
                )}
              </div>

              <form onSubmit={handleOpenConfirm} className="mt-5 border-t border-line pt-4">
                <h3 className="mb-3 text-sm font-semibold tracking-[0.08em] text-ink">
                  結帳資訊
                </h3>
                <div className="space-y-3">
                  <Input
                    label="聯絡人姓名 *"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="您的姓名"
                    required
                  />
                  <Input
                    label="聯絡電話 *"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="0912-345-678"
                    required
                  />
                  {orderType === "DELIVERY" && (
                    <Input
                      label="外送地址 *"
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="北港鎮路名、門牌、樓層"
                      required
                    />
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-ink">
                        預約日期 *
                      </label>
                      <select
                        value={pickupDate}
                        onChange={(e) => setPickupDate(e.target.value)}
                        className="h-9 w-full rounded-sm border border-line bg-paper px-2.5 text-sm text-ink outline-none focus:border-seal"
                        required
                      >
                        {dateOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-ink">
                        {orderType === "PICKUP" ? "取餐時段 *" : "送達時段 *"}
                      </label>
                      <select
                        value={effectiveSlot}
                        onChange={(e) => setSelectedSlot(e.target.value)}
                        disabled={availableSlots.length === 0}
                        className="h-9 w-full rounded-sm border border-line bg-paper px-2.5 text-sm text-ink outline-none focus:border-seal disabled:opacity-60"
                        required
                      >
                        {availableSlots.length === 0 ? (
                          <option value="">今日已無可預約時段</option>
                        ) : (
                          availableSlots.map((slot) => (
                            <option key={slot} value={slot}>
                              {slot}
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  </div>
                  <p className="text-[11px] text-ink-muted">
                    餐點需備餐時間，時段以 15 分鐘為單位，今日最早從下單起算 15 分鐘後可選。
                  </p>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink">
                      備註（選填）
                    </label>
                    <textarea
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="例如：不要辣、餐具兩份，外送地標"
                      rows={3}
                      className="w-full rounded-sm border border-line bg-paper px-3 py-2 text-sm text-ink outline-none placeholder:text-ink-muted/60 focus:border-seal"
                    />
                  </div>
                  <Input
                    label="LINE User ID（可選，LIFF/測試用）"
                    value={lineUserId ?? ""}
                    onChange={(e) => setLineUserId(e.target.value || null)}
                    placeholder="LIFF 自動帶入或用 ?lineUserId= 測試"
                  />
                </div>

                {error && (
                  <p className="mt-3 rounded-sm border border-seal/30 bg-[#fff6f5] px-3 py-2 text-sm text-seal">
                    {error}
                  </p>
                )}

                <Button
                  type="submit"
                  variant="seal"
                  className="mt-4 w-full"
                  disabled={
                    isSubmitting ||
                    isOrderingClosed ||
                    items.length === 0 ||
                    isDeliveryBelowMin ||
                    !effectiveSlot
                  }
                >
                  {isSubmitting
                    ? "送出中..."
                    : isOrderingClosed
                      ? orderingMode === "PAUSED"
                        ? "目前暫不接單"
                        : "目前休息中"
                      : `確認餐點並送出（${formatPrice(total)}）`}
                </Button>
                <p className="mt-3 text-[11px] leading-5 text-ink-muted">
                  送出前會先顯示餐點明細供確認，再由 server 端重新計算金額並建立訂單。
                  {lineUserId
                    ? "（已自動帶入 LINE User ID，將隨訂單送出）"
                    : liffStatus === "ready"
                      ? "（LIFF 已初始化，若未取得 profile 仍可手動用 URL ?lineUserId= 測試）"
                      : "（可由 URL 帶入 ?lineUserId= 測試；未設定 LIFF 時以一般網頁模式運作）"}
                </p>
              </form>
            </div>
          </div>
        </div>
      )}

      {isMyOrdersOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setIsMyOrdersOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-sm border border-line bg-paper p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <p className="text-xs tracking-[0.18em] text-ink-muted">MY ORDERS</p>
                <h3 className="font-serif-title mt-1 text-xl font-bold text-ink">
                  我的訂單（本機紀錄）
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsMyOrdersOpen(false)}
                className="rounded-sm border border-line px-2.5 py-1 text-xs text-ink hover:bg-paper-deep"
              >
                關閉
              </button>
            </div>

            <form onSubmit={handleLookupSubmit} className="mt-4 flex gap-2">
              <Input
                value={lookupOrderId}
                onChange={(e) => setLookupOrderId(e.target.value)}
                placeholder="輸入訂單編號查詢（例如 108）"
                aria-label="輸入訂單編號查詢"
              />
              <Button type="submit" variant="outline" size="sm">
                查詢
              </Button>
            </form>

            <div className="mt-4 max-h-72 space-y-2 overflow-y-auto">
              {recentOrders.length === 0 ? (
                <p className="py-8 text-center text-sm text-ink-muted">
                  此裝置尚無歷史訂單紀錄。
                </p>
              ) : (
                recentOrders.map((order) => (
                  <Link
                    key={order.id}
                    href={`/orders/${order.id}`}
                    onClick={() => setIsMyOrdersOpen(false)}
                    className="flex items-center justify-between rounded-sm border border-line bg-paper-deep/40 px-3 py-2.5 text-sm transition hover:border-seal/50 hover:bg-paper-deep"
                  >
                    <div>
                      <p className="font-serif-title font-bold text-ink">
                        #{order.id} · {order.type === "DELIVERY" ? "外送" : "自取"}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {ORDER_STATUS_LABEL[order.status] ?? order.status}
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-seal tabular-nums">
                      {formatPrice(order.totalAmount)}
                    </span>
                  </Link>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {isConfirmModalOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
          onClick={() => !isSubmitting && setIsConfirmModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-sm border border-line bg-paper p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-line pb-3">
              <p className="text-xs tracking-[0.18em] text-seal">CONFIRM ORDER</p>
              <h3 className="font-serif-title mt-1 text-xl font-bold text-ink">
                請確認您的餐點內容
              </h3>
            </div>

            <div className="mt-4 space-y-3 text-sm">
              <div className="space-y-1 rounded-sm border border-line bg-paper-deep/50 p-3 text-xs">
                <p>
                  <span className="text-ink-muted">取餐方式：</span>
                  <span className="font-medium">
                    {orderType === "DELIVERY" ? "北港外送" : "自取"}
                  </span>
                </p>
                <p>
                  <span className="text-ink-muted">聯絡資訊：</span>
                  <span className="font-medium">
                    {customerName}（{customerPhone}）
                  </span>
                </p>
                <p>
                  <span className="text-ink-muted">預約時段：</span>
                  <span className="font-medium">
                    {pickupDate} {effectiveSlot}
                  </span>
                </p>
                {orderType === "DELIVERY" && (
                  <p>
                    <span className="text-ink-muted">外送地址：</span>
                    <span className="font-medium">{deliveryAddress}</span>
                  </p>
                )}
                {note.trim() && (
                  <p>
                    <span className="text-ink-muted">備註：</span>
                    <span className="font-medium">{note.trim()}</span>
                  </p>
                )}
              </div>

              <ul className="max-h-52 divide-y divide-dashed divide-line/80 overflow-y-auto">
                {items.map((item) => (
                  <li
                    key={item.menuItemId}
                    className="flex items-center justify-between py-2"
                  >
                    <span>
                      {item.name} × {item.quantity}
                    </span>
                    <span className="tabular-nums">
                      {formatPrice(item.price * item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="space-y-1 border-t border-line pt-3 text-xs">
                <div className="flex justify-between text-ink-muted">
                  <span>餐點小計</span>
                  <span>{formatPrice(subtotal)}</span>
                </div>
                <div className="flex justify-between text-ink-muted">
                  <span>外送運費</span>
                  <span>{formatPrice(deliveryFee)}</span>
                </div>
                <div className="flex justify-between pt-1 text-sm font-bold text-seal">
                  <span>總計</span>
                  <span>{formatPrice(total)}</span>
                </div>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => setIsConfirmModalOpen(false)}
              >
                返回修改
              </Button>
              <Button
                type="button"
                variant="seal"
                disabled={isSubmitting}
                onClick={() => void submitOrder()}
              >
                {isSubmitting ? "送出中..." : "確認送出訂單"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}