"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getCartCount, getCartSubtotal, useCartStore } from "@/store/cart-store";
import { getBusinessHoursStatus } from "@/lib/business-hours";
import { formatPrice } from "@/lib/pricing";
import { getAvailableTimeSlots, getUpcomingDateOptions } from "@/lib/pickup-slots";

const DELIVERY_MIN_SUBTOTAL = 300;
const DELIVERY_FEE = 0;
const LAST_ORDER_STORAGE_KEY = "fuddi_last_order_id";
const CHINESE_NAME_RE = /^[一-鿿㐀-䶿·]{2,20}$/;

type MenuItemDTO = { id: number; name: string; price: number; isAvailable: boolean; categoryId: number; };
type CategoryDTO = { id: number; name: string; items: MenuItemDTO[]; };
type StoreConfigDTO = { name: string; address: string; phone: string; businessHours: string; deliveryFee: number; };
type MenuPageProps = { store: StoreConfigDTO; categories: CategoryDTO[]; };
type CreatedOrderResponse = {
  order: { id: number; type: "PICKUP" | "DELIVERY"; status: string; subtotal: number; deliveryFee: number; totalAmount: number; };
  summary: string;
  notification?: { linePush?: { attempted: boolean; delivered: boolean; reason?: string; }; };
};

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

  const dateOptions = useMemo(() => getUpcomingDateOptions(7), []);
  const [pickupDate, setPickupDate] = useState(() => dateOptions[0]?.value ?? "");
  const [pickupSlot, setPickupSlot] = useState("");

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [note, setNote] = useState("");
  const [lineUserId, setLineUserId] = useState<string | null>(null);
  const [trackOrderIdInput, setTrackOrderIdInput] = useState("");
  const [lastOrderId, setLastOrderId] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<CreatedOrderResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState<Date | null>(null);

  const timeSlots = useMemo(() => getAvailableTimeSlots(pickupDate), [pickupDate]);
  const effectiveSlot = timeSlots.includes(pickupSlot) ? pickupSlot : (timeSlots[0] ?? "");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LAST_ORDER_STORAGE_KEY);
      if (saved) queueMicrotask(() => setLastOrderId(saved));
    } catch {}
  }, []);

  useEffect(() => {
    let cancelled = false;
    let intervalId: ReturnType<typeof setInterval> | undefined;
    const params = new URLSearchParams(window.location.search);
    const idFromQuery = params.get("lineUserId")?.trim() || null;
    if (idFromQuery) queueMicrotask(() => { if (!cancelled) setLineUserId(idFromQuery); });

    const msToNextMinute = 60_000 - (Date.now() % 60_000);
    const timeoutId = setTimeout(() => {
      if (cancelled) return;
      setNow(new Date());
      intervalId = setInterval(() => { if (!cancelled) setNow(new Date()); }, 60_000);
    }, msToNextMinute);

    (async () => {
      const liffId = process.env.NEXT_PUBLIC_LIFF_ID?.trim();
      if (!liffId || !window.liff) return;
      try {
        await window.liff.init({ liffId });
        if (window.liff.isLoggedIn()) {
          const profile = await window.liff.getProfile();
          if (!cancelled && profile.userId) setLineUserId(profile.userId);
        }
      } catch {}
    })();

    return () => { cancelled = true; clearTimeout(timeoutId); if (intervalId) clearInterval(intervalId); };
  }, []);

  const subtotal = getCartSubtotal(items);
  const cartCount = getCartCount(items);
  const deliveryFee = DELIVERY_FEE;
  const total = subtotal;
  const isDeliveryBelowMin = orderType === "DELIVERY" && subtotal < DELIVERY_MIN_SUBTOTAL;
  const remainingForDelivery = Math.max(0, DELIVERY_MIN_SUBTOTAL - subtotal);
  const businessStatus = useMemo(() => getBusinessHoursStatus(now ?? new Date()), [now]);
  const hoursSummary = store.businessHours;

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories
      .filter((c) => activeCategoryId === "ALL" || c.id === activeCategoryId)
      .map((c) => ({ ...c, items: c.items.filter((item) => !q || item.name.toLowerCase().includes(q)) }))
      .filter((c) => c.items.length > 0);
  }, [categories, activeCategoryId, search]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCopied(false);

    if (items.length === 0) { setError("請先選擇至少一項餐點。"); return; }
    if (!CHINESE_NAME_RE.test(customerName.trim())) {
      setError("聯絡人姓名為必填，且須為 2～20 個中文字。");
      return;
    }
    if (orderType === "DELIVERY" && subtotal < DELIVERY_MIN_SUBTOTAL) {
      setError(`北港鎮外送需滿 NT$${DELIVERY_MIN_SUBTOTAL}（還差 NT$${remainingForDelivery}）。`);
      return;
    }
    if (!pickupDate || !effectiveSlot) {
      setError("請選擇預約日期與 15 分鐘時段（從現在起算 +15 分鐘）。");
      return;
    }

    const scheduledLabel = `${pickupDate} ${effectiveSlot}`;
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: orderType,
          customerName: customerName.trim(),
          customerPhone,
          deliveryAddress: orderType === "DELIVERY" ? deliveryAddress : undefined,
          pickupTime: scheduledLabel,
          note: note || undefined,
          lineUserId: lineUserId || undefined,
          items: items.map((i) => ({ menuItemId: i.menuItemId, quantity: i.quantity })),
        }),
      });
      const data = (await res.json()) as CreatedOrderResponse & { error?: string };
      if (!res.ok) { setError(data.error || "建立訂單失敗，請稍後再試。"); return; }
      setCreatedOrder(data);
      setLastOrderId(String(data.order.id));
      try { window.localStorage.setItem(LAST_ORDER_STORAGE_KEY, String(data.order.id)); } catch {}
      setIsCartOpen(false);
      clear();
    } catch {
      setError("網路連線異常，請稍後再試。");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCopySummary() {
    if (!createdOrder?.summary) return;
    try { await navigator.clipboard.writeText(createdOrder.summary); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); }
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="border-b border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <div className="flex items-center gap-3.5">
            <img src="/logo.png" alt={store.name} className="h-14 w-14 shrink-0 rounded-full border border-line bg-paper-deep object-cover" />
            <div>
              <p className="text-xs tracking-[0.22em] text-ink-muted">BEIGANG · MENU &amp; ORDER</p>
              <h1 className="font-serif-title mt-1 text-2xl font-bold tracking-[0.08em] sm:text-3xl">{store.name}</h1>
              <p className="mt-1 text-xs text-ink-muted">{store.address} · {store.phone}</p>
              <p className="mt-1 text-xs text-ink-muted">{hoursSummary} {"?"} <span className={businessStatus.isOpen ? "text-emerald-700" : "text-seal"}>{businessStatus.label}</span></p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setIsCartOpen(true)} className="inline-flex items-center gap-2 rounded-sm border border-line bg-paper-deep px-3 py-2 text-xs font-medium text-ink hover:bg-paper">
              <span>購物車</span>
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-seal px-1.5 text-[11px] font-bold text-white tabular-nums">{cartCount}</span>
            </button>
            <Link href="/admin" className="rounded-sm border border-line px-3 py-2 text-xs text-ink-muted hover:bg-paper-deep hover:text-ink">店家後台</Link>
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
                  <h2 className="font-serif-title mt-1 text-xl font-bold">訂單已建立（#{createdOrder.order.id}）</h2>
                </div>
                <div className="flex items-center gap-2">
                  <Link href={`/orders/${createdOrder.order.id}`}><Button type="button" variant="seal" size="sm">追蹤訂單進度</Button></Link>
                  <Button type="button" variant="outline" size="sm" onClick={handleCopySummary}>{copied ? "已複製明細" : "複製訂單明細"}</Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setCreatedOrder(null)}>關閉</Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <pre className="whitespace-pre-wrap rounded-sm border border-line bg-paper p-3 text-xs leading-6 text-ink">{createdOrder.summary}</pre>
            </CardContent>
          </Card>
        )}

        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-sm border border-line bg-paper-deep/60 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-ink-muted">取餐方式：</span>
            <button type="button" onClick={() => setOrderType("PICKUP")} className={`rounded-sm px-3 py-1.5 text-xs font-medium ${orderType === "PICKUP" ? "bg-seal text-white" : "border border-line bg-paper text-ink"}`}>自取（免運）</button>
            <button type="button" onClick={() => setOrderType("DELIVERY")} className={`rounded-sm px-3 py-1.5 text-xs font-medium ${orderType === "DELIVERY" ? "bg-seal text-white" : "border border-line bg-paper text-ink"}`}>北港外送（滿 NT$300 免運）</button>
          </div>
          <div className="w-full sm:w-64"><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜尋餐點名稱..." /></div>
        </div>

        <div className="mb-6 flex flex-wrap gap-2">
          <button type="button" onClick={() => setActiveCategoryId("ALL")} className={`rounded-sm px-3 py-1.5 text-xs font-medium ${activeCategoryId === "ALL" ? "bg-ink text-paper" : "border border-line bg-paper text-ink-muted"}`}>全部餐點</button>
          {categories.map((cat) => (
            <button key={cat.id} type="button" onClick={() => setActiveCategoryId(cat.id)} className={`rounded-sm px-3 py-1.5 text-xs font-medium ${activeCategoryId === cat.id ? "bg-ink text-paper" : "border border-line bg-paper text-ink-muted"}`}>{cat.name}</button>
          ))}
        </div>

        <section className="space-y-8">
          {filteredCategories.map((category) => (
            <div key={category.id}>
              <div className="mb-3 flex items-baseline justify-between border-b border-line pb-2">
                <h2 className="font-serif-title text-xl font-bold tracking-[0.06em]">{category.name}</h2>
                <span className="text-xs text-ink-muted">{category.items.length} 品</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {category.items.map((item) => {
                  const cartItem = items.find((i) => i.menuItemId === item.id);
                  return (
                    <Card key={item.id}>
                      <CardContent className="flex items-center justify-between gap-3 py-4">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-ink">{item.name}</p>
                          <p className="mt-1 text-sm font-semibold text-seal">{formatPrice(item.price)}</p>
                        </div>
                        {!item.isAvailable ? (
                          <span className="rounded-sm bg-paper-deep px-2.5 py-1 text-xs text-ink-muted">已售完</span>
                        ) : cartItem ? (
                          <div className="flex items-center gap-1.5">
                            <button type="button" onClick={() => decrement(item.id)} className="h-8 w-8 rounded-sm border border-line text-sm">−</button>
                            <span className="w-6 text-center text-sm font-medium tabular-nums">{cartItem.quantity}</span>
                            <button type="button" onClick={() => increment(item.id)} className="h-8 w-8 rounded-sm border border-seal bg-seal text-sm text-white">+</button>
                          </div>
                        ) : (
                          <Button type="button" variant="outline" size="sm" onClick={() => addItem({ menuItemId: item.id, name: item.name, price: item.price })}>加入</Button>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>
          ))}
        </section>

        <section id="order-tracker" className="mt-10 rounded-sm border border-line bg-paper p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-serif-title text-base font-bold">訂單追蹤</h2>
            {lastOrderId && (<Link href={`/orders/${lastOrderId}`} className="text-xs font-medium text-seal underline underline-offset-2">查看最近訂單 #{lastOrderId}</Link>)}
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="w-48"><Input value={trackOrderIdInput} onChange={(e) => setTrackOrderIdInput(e.target.value.replace(/\D/g, ""))} placeholder="輸入訂單編號（例 19）" /></div>
            {trackOrderIdInput ? (
              <Link href={`/orders/${trackOrderIdInput}`}><Button type="button" variant="outline" size="sm">查詢進度</Button></Link>
            ) : (
              <Button type="button" variant="outline" size="sm" disabled>查詢進度</Button>
            )}
          </div>
        </section>
      </main>

      <button type="button" onClick={() => setIsCartOpen(true)} className="fixed bottom-5 right-5 z-40 flex items-center gap-2.5 rounded-full bg-seal px-5 py-3.5 text-sm font-medium text-white shadow-lg">
        <span>購物車</span>
        <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-amber-300 px-1.5 text-xs font-bold text-ink tabular-nums">{cartCount}</span>
        <span className="text-xs opacity-90">{formatPrice(total)}</span>
      </button>

      {isCartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={() => setIsCartOpen(false)}>
          <div className="flex h-full w-full max-w-md flex-col bg-paper shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div><p className="text-xs tracking-[0.2em] text-ink-muted">YOUR ORDER</p><h2 className="font-serif-title mt-0.5 text-xl font-bold">購物車 / 結帳</h2></div>
              <button type="button" onClick={() => setIsCartOpen(false)} className="rounded-sm border border-line px-2.5 py-1 text-xs">關閉</button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {items.length === 0 ? (
                <p className="py-10 text-center text-sm text-ink-muted">尚未選擇餐點。</p>
              ) : (
                <div className="space-y-3">
                  {items.map((item) => (
                    <div key={item.menuItemId} className="flex items-center justify-between gap-3 border-b border-dashed border-line/80 pb-3 last:border-0">
                      <div><p className="text-sm font-medium">{item.name}</p><p className="text-xs text-ink-muted">{formatPrice(item.price)} × {item.quantity}</p></div>
                      <div className="flex items-center gap-1.5">
                        <button type="button" onClick={() => decrement(item.menuItemId)} className="h-7 w-7 rounded-sm border border-line text-sm">−</button>
                        <span className="w-6 text-center text-sm tabular-nums">{item.quantity}</span>
                        <button type="button" onClick={() => increment(item.menuItemId)} className="h-7 w-7 rounded-sm border border-seal bg-seal text-sm text-white">+</button>
                        <button type="button" onClick={() => removeItem(item.menuItemId)} className="ml-1 text-xs text-ink-muted underline">移除</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="mt-5 border-t border-line pt-4 text-sm">
                <div className="flex justify-between py-1 text-ink-muted"><span>餐點小計</span><span>{formatPrice(subtotal)}</span></div>
                <div className="flex justify-between py-1 text-ink-muted"><span>運費</span><span>{formatPrice(deliveryFee)}</span></div>
                <div className="mt-2 flex justify-between border-t border-line pt-3 text-base font-semibold"><span>總計</span><span className="text-seal">{formatPrice(total)}</span></div>
                {isDeliveryBelowMin && <p className="mt-2 rounded-sm border border-amber-400/60 bg-amber-50 px-3 py-2 text-xs text-amber-900">北港鎮外送需滿 NT${DELIVERY_MIN_SUBTOTAL}，還差 NT${remainingForDelivery}。</p>}
              </div>
              <form onSubmit={handleSubmit} className="mt-5 border-t border-line pt-4 space-y-3">
                <Input label="聯絡人姓名（中文） *" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="請輸入中文姓名" required />
                <Input label="聯絡電話 *" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="0912-345-678" required />
                {orderType === "DELIVERY" && (<Input label="外送地址 *" value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} placeholder="北港鎮路名、門牌、樓層" required />)}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink">預約日期 *</label>
                    <select value={pickupDate} onChange={(e) => setPickupDate(e.target.value)} className="h-9 w-full rounded-sm border border-line bg-paper px-2.5 text-sm text-ink">
                      {dateOptions.map((d) => (<option key={d.value} value={d.value}>{d.label}</option>))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink">{orderType === "PICKUP" ? "取餐時段 *" : "送達時段 *"}</label>
                    <select value={effectiveSlot} onChange={(e) => setPickupSlot(e.target.value)} disabled={timeSlots.length === 0} className="h-9 w-full rounded-sm border border-line bg-paper px-2.5 text-sm text-ink">
                      {timeSlots.length === 0 ? (<option value="">今日已無可預約時段</option>) : (timeSlots.map((slot) => (<option key={slot} value={slot}>{slot}</option>)))}
                    </select>
                  </div>
                </div>
                <div><label className="mb-1 block text-xs font-medium text-ink">備註（選填）</label><textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="例如：不要辣、餐具兩份" rows={2} className="w-full rounded-sm border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-seal focus:outline-none" /></div>
                <p className="text-[11px] leading-5 text-ink-muted">{lineUserId ? "已自動帶入 LINE 帳號，送出後將同步通知。" : "未偵測到 LINE 帳號，仍可以一般網頁模式送出訂單。"}</p>
                {error && <p className="rounded-sm border border-seal/30 bg-[#fff6f5] px-3 py-2 text-sm text-seal">{error}</p>}
                <Button type="submit" variant="seal" className="w-full" disabled={isSubmitting || items.length === 0 || isDeliveryBelowMin || !effectiveSlot}>
                  {isSubmitting ? "送出中..." : `送出訂單（${formatPrice(total)}）`}
                </Button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}