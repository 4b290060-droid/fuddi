"use client";
import Link from "next/link";


const CHINESE_NAME_RE = /^[\u4e00-\u9fff\u3400-\u4dbf·]{2,20}$/;
import {useEffect, useMemo, useState, useSyncExternalStore} from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  getCartCount,
  getCartSubtotal,
  useCartStore,
} from "@/store/cart-store";
import {
  getBusinessHoursStatus,
  getPickupSlotsForDate,
  isClosedDate,
} from "@/lib/business-hours";
import { formatPrice, normalizeDeliveryFee, isInBeigangTownship } from "@/lib/pricing";
import { initLiff } from "@/lib/liff";

const BEIGANG_MIN_DELIVERY = 300;

export interface MenuItemDTO {
  id: number;
  name: string;
  description: string | null;
  price: number;
  imageUrl: string | null;
  isAvailable: boolean;
  categoryId?: number;
}

export interface CategoryDTO {
  id: number;
  name: string;
  items: MenuItemDTO[];
}

export interface StoreConfigDTO {
  name: string;
  address: string;
  phone: string;
  businessHours: string;
  deliveryFee: number;
  orderingMode?: string;
  statusNote?: string | null;
}

interface ClosedDateProp {
  date: string;
  reason: string | null;
  period?: "FULL" | "AM" | "PM";
}

interface MenuPageProps {
  store: StoreConfigDTO;
  categories: CategoryDTO[];
  closedDates?: ClosedDateProp[];
}

interface CreatedOrderResponse {
  order: {
    id: number;
    type: "PICKUP" | "DELIVERY";
    status: string;
    subtotal: number;
    deliveryFee: number;
    totalAmount: number;
    note?: string | null;
  };
  summary: string;
  needsOwnerDeliveryConfirmation?: boolean;
  notification?: {
    linePush?: {
      attempted: boolean;
      delivered: boolean;
      reason?: string;
    };
  };
}

declare global {
  interface Window {
    liff?: {
      init: (args: { liffId: string }) => Promise<void>;
      isLoggedIn: () => boolean;
      isInClient?: () => boolean;
      login?: (params?: { redirectUri?: string }) => void;
      getProfile: () => Promise<{ userId: string; displayName?: string }>;
    };
  }
}

function getInitialQueryLineUserId(): string | null {
  if (typeof window === "undefined") return null;
  const id = new URLSearchParams(window.location.search).get("lineUserId")?.trim();
  return id || null;
}
function normalizeMenuImageUrl(imageUrl: string | null): string {
  const trimmed = imageUrl?.trim() || "";
  if (!trimmed) return "";
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("/") ||
    trimmed.startsWith("data:")
  ) {
    return trimmed;
  }
  return `/api/img/${encodeURIComponent(trimmed)}`;
}

function MenuItemImage({
  imageUrl,
  name,
}: {
  imageUrl: string | null;
  name: string;
}) {
  const cleanUrl = normalizeMenuImageUrl(imageUrl);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const failed = Boolean(cleanUrl) && failedUrl === cleanUrl;
  const showLogo = !cleanUrl || failed;

  return (
    <img
      src={showLogo ? "/logo.png?v=3" : cleanUrl}
      alt={name}
      className={
        showLogo
          ? "h-16 w-16 shrink-0 rounded-lg bg-paper-deep object-contain p-1"
          : "h-16 w-16 shrink-0 rounded-lg object-cover"
      }
      onError={() => {
        if (cleanUrl && failedUrl !== cleanUrl) {
          setFailedUrl(cleanUrl);
        }
      }}
    />
  );
}
export function MenuPage({ store, categories, closedDates = [] }: MenuPageProps) {
  const orderType = useCartStore((s) => s.orderType);
  const items = useCartStore((s) => s.items);
  const setOrderType = useCartStore((s) => s.setOrderType);
  const addItem = useCartStore((s) => s.addItem);
  const increment = useCartStore((s) => s.increment);
  const decrement = useCartStore((s) => s.decrement);
  const removeItem = useCartStore((s) => s.removeItem);
  const clear = useCartStore((s) => s.clear);

  const [activeCategoryId, setActiveCategoryId] = useState<number | "ALL">("ALL");
  const [search, setSearch] = useState("");
  const [isCartOpen, setIsCartOpen] = useState(false);

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [pickupTime, setPickupTime] = useState("盡快");
  const [slotAnchorMs, setSlotAnchorMs] = useState<number>(0);
  useEffect(() => {
    if (!isCartOpen) return;
    const t = window.setTimeout(() => setSlotAnchorMs(Date.now()), 0);
    const timer = window.setInterval(() => setSlotAnchorMs(Date.now()), 60_000);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(timer);
    };
  }, [isCartOpen]);
  const pickupDateOptions = useMemo(() => {
    const baseMs = slotAnchorMs;
    return Array.from({ length: 7 }, (_, offset) => {
      const d = new Date(baseMs + offset * 24 * 60 * 60 * 1000);
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const dd = String(d.getDate()).padStart(2, "0");
      const value = `${yyyy}-${mm}-${dd}`;
      const label = offset === 0 ? `\u4eca\u5929\uff08${mm}/${dd}\uff09` : offset === 1 ? `\u660e\u5929\uff08${mm}/${dd}\uff09` : `${mm}/${dd}`;
      return { value, label, isToday: offset === 0 };
    });
  }, [slotAnchorMs]);
  const [pickupDate, setPickupDate] = useState<string>(() =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date()),
  );
    const closedDateMap = useMemo(() => {
    const map = new Map<string, { date: string; reason: string | null; period: "FULL" | "AM" | "PM" }>();
    for (const c of closedDates) {
      const period = c.period === "AM" || c.period === "PM" ? c.period : "FULL";
      map.set(c.date, {
        date: c.date,
        reason: c.reason ?? null,
        period,
      });
    }
    return map;
  }, [closedDates]);

  const selectedClosed = closedDateMap.get(pickupDate);

  const pickupSlots = useMemo(() => {
    if (selectedClosed?.period === "FULL") return [];
    const anchorDate = new Date(slotAnchorMs);
    const rawSlots = getPickupSlotsForDate(pickupDate, anchorDate, 15);
    if (!selectedClosed) return rawSlots;
    return rawSlots.filter((slot) => {
      const hour = Number(slot.split(":")[0] ?? 0);
      if (selectedClosed.period === "AM") return hour >= 15; // 休早：只留 16:30–19:00
      if (selectedClosed.period === "PM") return hour < 15;  // 休晚：只留 10:00–14:00
      return true;
    });
  }, [slotAnchorMs, pickupDate, selectedClosed]);

  const isSelectedDateClosed = useMemo(
    () => isClosedDate(pickupDate) || selectedClosed?.period === "FULL",
    [pickupDate, selectedClosed],
  );

const [note, setNote] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [lineUserId, setLineUserId] = useState<string | null>(() =>
    getInitialQueryLineUserId(),
  );
  const [liffStatus, setLiffStatus] = useState<"idle" | "ready" | "fallback">("idle");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const LAST_ORDER_EVENT = "fuddi:last-order-id";
function subscribeLastOrderId(cb: () => void) {
  if (typeof window === "undefined") return () => {};
  const handler = () => cb();
  window.addEventListener("storage", handler);
  window.addEventListener(LAST_ORDER_EVENT, handler);
  return () => { window.removeEventListener("storage", handler); window.removeEventListener(LAST_ORDER_EVENT, handler); };
}
function getLastOrderIdSnapshot(): string | null {
  if (typeof window === "undefined") return null;
  try { return window.localStorage.getItem("fuddi_last_order_id"); } catch { return null; }
}
  const [createdOrder, setCreatedOrder] = useState<CreatedOrderResponse | null>(null);
  const storedOrderId = useSyncExternalStore(subscribeLastOrderId, getLastOrderIdSnapshot, () => null);
  const lastOrderId = createdOrder?.order?.id ? String(createdOrder.order.id) : storedOrderId;
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    let cancelled = false;
    let intervalId: ReturnType<typeof setInterval> | undefined;

    const idFromQuery = getInitialQueryLineUserId();
    const msToNextMinute = 60_000 - (Date.now() % 60_000);
    const timeoutId = setTimeout(() => {
      if (cancelled) return;
      setNow(new Date());
      intervalId = setInterval(() => {
        if (!cancelled) setNow(new Date());
      }, 60_000);
    }, msToNextMinute);

    (async () => {
      const res = await initLiff({ loginIfInClient: !idFromQuery });
      if (cancelled) return;

      if (!res.enabled || !res.initialized) {
        if (idFromQuery) {
          setLineUserId(idFromQuery);
        }
        setLiffStatus("fallback");
        return;
      }

      if (res.lineUserId) {
        setLineUserId(res.lineUserId);
      } else if (idFromQuery) {
        setLineUserId(idFromQuery);
      }
      setLiffStatus("ready");
    })();

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
      if (intervalId) clearInterval(intervalId);
    };
  }, []);

  const subtotal = getCartSubtotal(items);
  const cartCount = getCartCount(items);

  const trimmedAddress = deliveryAddress.trim();
  const isBeigangDelivery =
    orderType === "DELIVERY" && trimmedAddress.includes("北港");
  const isOutsideBeigangDelivery =
    orderType === "DELIVERY" &&
    trimmedAddress.length > 0 &&
    !trimmedAddress.includes("北港");

  const isDeliveryBelowMin = isBeigangDelivery && subtotal < BEIGANG_MIN_DELIVERY;
  const remainingForDelivery = Math.max(0, BEIGANG_MIN_DELIVERY - subtotal);

  const deliveryFee =
    orderType === "PICKUP"
      ? 0
      : isBeigangDelivery
        ? 0
        : normalizeDeliveryFee(store.deliveryFee);
  const total = subtotal + deliveryFee;

  const orderingMode = store.orderingMode ?? "OPEN";
  const todayStr = useMemo(() => {
    const base = new Date(slotAnchorMs || Date.now());
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(base);
  }, [slotAnchorMs]);
  const isFutureReservation =
    Boolean(pickupDate) &&
    pickupDate > todayStr &&
    Boolean(pickupTime) &&
    pickupTime !== "盡快";
  const isOrderingClosed = orderingMode !== "OPEN" && !isFutureReservation;
  const isSelectedPeriodClosed = useMemo(() => {
    if (!selectedClosed) return false;
    if (selectedClosed.period === "FULL") return true;
    if (orderType === "DELIVERY") return false;
    if (!pickupTime || pickupTime === "盡快") {
      return pickupSlots.length === 0;
    }
    const hour = Number(pickupTime.split(":")[0] ?? NaN);
    if (Number.isNaN(hour)) return false;
    if (selectedClosed.period === "AM") return hour < 15;
    if (selectedClosed.period === "PM") return hour >= 15;
    return false;
  }, [selectedClosed, orderType, pickupTime, pickupSlots]);
  const isSubmitBlocked =
    isSubmitting ||
    items.length === 0 ||
    isDeliveryBelowMin ||
    isOrderingClosed ||
    isSelectedDateClosed ||
    isSelectedPeriodClosed;
  const orderingStatusLabel =
    orderingMode === "PAUSED"
      ? "暫不接單"
      : orderingMode === "CLOSED"
        ? "休息中"
        : null;

  const businessStatus = useMemo(
    () => getBusinessHoursStatus(now ?? new Date()),
    [now],
  );
  const hoursSummary = store.businessHours;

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

    function handleSubmit(e: React.FormEvent) {
    e?.preventDefault();
    if (isSubmitting) return;
    setError(null);
    setIsConfirmOpen(true);
  }
async function handleSubmitConfirmed(e?: React.FormEvent) {
    if (!CHINESE_NAME_RE.test(customerName.trim())) {
      setError("聯絡人姓名為必填，且須為 2～20 個中文字。");
      return;
    }

    e?.preventDefault();
    setError(null);
    setCopied(false);

    if (isSelectedDateClosed || isSelectedPeriodClosed) {
      const reasonText = selectedClosed?.reason ? `（${selectedClosed.reason}）` : "";
      const periodText =
        selectedClosed?.period === "AM"
          ? "上午時段公休"
          : selectedClosed?.period === "PM"
            ? "晚上時段公休"
            : "公休";
      setError(`${pickupDate} 為${periodText}${reasonText}，無法下單。`);
      return;
    }

    if (isOrderingClosed) {
      setError(
        store.statusNote
          ? `目前${orderingStatusLabel}：${store.statusNote}`
          : `目前${orderingStatusLabel}，暫停線上訂餐。`,
      );
      return;
    }

    if (items.length === 0) {
      setError("請先選擇至少一項餐點。");
      return;
    }

    if (orderType === "DELIVERY" && !trimmedAddress) {
      setError("外送訂單請填寫送達地址。");
      return;
    }

    if (isDeliveryBelowMin) {
      setError(
        `北港鎮外送需滿 NT$${BEIGANG_MIN_DELIVERY}（目前小計 NT$${subtotal}，還差 NT$${remainingForDelivery}）。`,
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: orderType,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          deliveryAddress: orderType === "DELIVERY" ? trimmedAddress : undefined,
          pickupTime: orderType === "PICKUP" ? (pickupTime && pickupDate !== pickupDateOptions[0]?.value ? `${pickupDate} ${pickupTime}` : pickupTime) : undefined,
          note: note.trim() || undefined,
          lineUserId: lineUserId || undefined,
          website,
          items: items.map((i) => ({
            menuItemId: i.menuItemId,
            quantity: i.quantity,
          })),
        }),
      });

      const data = (await res.json()) as CreatedOrderResponse & { error?: string };
      if (!res.ok) {
        setError(data.error || "建立訂單失敗，請稍後再試。");
        return;
      }

      setCreatedOrder(data);
      setIsCartOpen(false);
      setNote("");
      clear();
    } catch {
      setError("網路連線異常，請稍後再試。");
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
                {hoursSummary} ·{" "}
                {isOrderingClosed ? (
                  <span className="font-semibold text-seal">
                    {orderingStatusLabel}
                    {store.statusNote ? `（${store.statusNote}）` : ""}
                  </span>
                ) : (
                  <span className={businessStatus.isOpen ? "text-emerald-700" : "text-seal"}>
                    {businessStatus.label}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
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
                      <Link
              href={(createdOrder?.order?.id ?? lastOrderId) ? `/orders/${encodeURIComponent(String(createdOrder?.order?.id ?? lastOrderId))}` : "/orders"}
              className="inline-flex h-9 items-center rounded-sm border border-line bg-paper px-3 text-xs font-medium text-ink hover:bg-ink/5"
            >
              我的訂單
            </Link>
</div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        {isOrderingClosed && (
          <div className="mb-5 rounded-sm border border-seal/40 bg-[#fff6f5] px-4 py-3 text-sm text-seal">
            <span className="font-semibold">目前{orderingStatusLabel}</span>
            {store.statusNote
              ? `：${store.statusNote}`
              : "，目前暫停線上訂餐，但您仍可先瀏覽菜單。"}
          </div>
        )}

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
                  <Link href={`/orders/${createdOrder.order.id}`}><Button type="button" variant="seal" size="sm">追蹤訂單進度</Button></Link>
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
            <CardContent className="space-y-2">
              {createdOrder.needsOwnerDeliveryConfirmation && (
                <p className="rounded-sm border border-amber-400/70 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                  此地址非雲林縣北港鎮，已標記為「待老闆確認外送與運費」，店家將與您聯繫。
                </p>
              )}
              <pre className="whitespace-pre-wrap rounded-sm border border-line bg-paper p-3 text-xs leading-6 text-ink">
                {createdOrder.summary}
              </pre>
              {createdOrder.notification?.linePush && (
                <p className="text-xs text-ink-muted">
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
              自取（即可送）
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
              外送（北港滿 NT$300 即可送）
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
          {filteredCategories.map((category) => (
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
                          <MenuItemImage
                            key={`${item.id}-${item.imageUrl ?? "none"}`}
                            imageUrl={item.imageUrl}
                            name={item.name}
                          />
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
            ))}
        </section>
      
      <section id="order-tracker" className="mt-8 space-y-3 rounded-sm border border-line bg-paper p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif-title text-base font-bold">訂單追蹤</h2>
          <span className="text-xs text-ink-muted">輸入訂單編號或手機查詢最新狀態</span>
        </div>
        <p className="text-xs text-ink-muted">
          送出訂單後可於此追蹤製作進度；若需重新查詢，請重新整理或致電門市。
        </p>
      </section>
    {isConfirmOpen ? (
  <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4">
    <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-sm border border-line bg-paper p-5 shadow-xl">
      <p className="text-xs tracking-[0.16em] text-seal">CONFIRM ORDER</p>
      <h3 className="mt-1 text-lg font-bold text-ink">{"確認送出訂單與餐點明細"}</h3>
      <div className="mt-3 space-y-1.5 rounded-sm border border-line/70 bg-[#fffaf8] p-3 text-xs text-ink/85">
        <div>{"取餐方式："}{orderType === "PICKUP" ? "自取" : "外送"}</div>
        {orderType === "PICKUP" && pickupTime ? <div>{"取餐時間："}{pickupDate} {pickupTime}</div> : null}
        {orderType !== "PICKUP" && deliveryAddress ? <div>{"送達地址："}{deliveryAddress}</div> : null}
        {note?.trim() ? <div>{"備註："}{note.trim()}</div> : null}
      </div>
      <div className="mt-3 divide-y divide-line/60 rounded-sm border border-line/70 bg-paper">
        {items.map((row) => {
          const qty = Number(row.quantity ?? 1);
          const price = Number(row.price ?? 0);
          return (
            <div key={String(row.menuItemId)} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <div className="min-w-0">
                <div className="truncate font-medium text-ink">{row.name}</div>
                <div className="text-xs text-ink/60">{formatPrice(price)} x {qty}</div>
              </div>
              <div className="shrink-0 font-medium text-ink">{formatPrice(price * qty)}</div>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-sm font-bold text-ink">
        <span>{"合計金額"}</span>
        <span>{formatPrice(total)}</span>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={() => setIsConfirmOpen(false)} className="rounded-sm border border-line px-3 py-1.5 text-sm text-ink">{"返回修改"}</button>
        <button type="button" disabled={isSubmitBlocked} onClick={() => { setIsConfirmOpen(false); void handleSubmitConfirmed(); }} className="rounded-sm bg-seal px-4 py-1.5 text-sm font-medium text-white">{isSubmitting ? "送出中..." : "確認明細並送出"}</button>
      </div>
    </div>
  </div>
) : null}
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
                  <span>
                    {orderType === "PICKUP"
                      ? "運費（自取）"
                      : isOutsideBeigangDelivery
                        ? "運費（北港鎮外待確認）"
                        : "運費（北港鎮滿 300 即可送）"}
                  </span>
                  <span>{formatPrice(deliveryFee)}</span>
                </div>
                <div className="mt-2 flex justify-between border-t border-line pt-3 text-base font-semibold text-ink">
                  <span>總計</span>
                  <span className="text-seal">{formatPrice(total)}</span>
                </div>
                <p className="mt-2 text-xs text-ink-muted">
                  * 北港鎮滿 NT$300 免外送費；非北港鎮外送不適用此限制，送出後由老闆確認是否外送及運費。
                </p>
                {isDeliveryBelowMin && (
                  <p className="mt-2 rounded-sm border border-amber-400/60 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    北港鎮外送需滿 NT${BEIGANG_MIN_DELIVERY}，還差 NT${remainingForDelivery}。
                  </p>
                )}
                {isOutsideBeigangDelivery && (
                  <p className="mt-2 rounded-sm border border-amber-400/70 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                    此地址非雲林縣北港鎮，不適用滿 NT$300 外送限制，送出後將由老闆確認是否外送及運費。
                  </p>
                )}
              </div>

              <form onSubmit={handleSubmit} className="mt-5 border-t border-line pt-4">
                <h3 className="mb-3 text-sm font-semibold tracking-[0.08em] text-ink">
                  結帳資訊
                </h3>
                <input
                  type="text"
                  name="website"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  className="hidden"
                  tabIndex={-1}
                  autoComplete="off"
                />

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
                  {orderType === "DELIVERY" ? (
                    <Input
                      label="外送地址 *"
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="雲林縣北港鎮路名、門牌、樓層"
                      required
                    />
                  ) : (
                    <div className="space-y-2">
  <div>
    <label className="mb-1 block text-xs font-medium text-ink">取餐日期（支援預訂） *</label>
    <select
      value={pickupDate}
      onChange={(e) => { setPickupDate(e.target.value); setPickupTime(""); }}
      className="h-9 w-full rounded-sm border border-line bg-paper px-2.5 text-sm text-ink"
      required
    >
      {pickupDateOptions.map((d) => (
        <option key={d.value} value={d.value}>{d.label}</option>
      ))}
    </select>
  </div>
  <div>
    <label className="mb-1 block text-xs font-medium text-ink">預計取餐時間（含 15 分鐘備料緩衝） *</label>
    <select
      value={pickupTime}
      onChange={(e) => setPickupTime(e.target.value)}
      className="h-9 w-full rounded-sm border border-line bg-paper px-2.5 text-sm text-ink"
      disabled={!pickupSlots.length}
      required
    >
      <option value="">{pickupSlots.length ? "請選擇取餐時段" : "今日已無可選時段，請改選預訂日期"}</option>
      {pickupSlots.map((slot) => (
        <option key={slot} value={slot}>{slot}</option>
      ))}
    </select>
  </div>
</div>
                  )}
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
                  </div>

                {error && (
                  <p className="mt-3 rounded-sm border border-seal/30 bg-[#fff6f5] px-3 py-2 text-sm text-seal">
                    {error}
                  </p>
                )}

                {isOrderingClosed && (
                  <p className="mt-3 rounded-sm border border-seal/30 bg-[#fff6f5] px-3 py-2 text-xs text-seal">
                    目前{orderingStatusLabel}
                    {store.statusNote ? `：${store.statusNote}` : "，暫停線上訂餐。"}
                  </p>
                )}

                <Button
                  type="submit"
                  variant="seal"
                  className="mt-4 w-full"
                  disabled={isSubmitBlocked}
                >
                  {isOrderingClosed
                    ? `目前${orderingStatusLabel}`
                    : isSelectedDateClosed || isSelectedPeriodClosed
                      ? `${pickupDate} 公休中`
                    : isSubmitting
                      ? "送出中..."
                      : `送出訂單（${formatPrice(total)}）`}
                </Button>
                <p className="mt-3 text-[11px] leading-5 text-ink-muted">
                  送出後由系統於 server 端重新計算金額並建立訂單。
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
    </div>
  );
}






