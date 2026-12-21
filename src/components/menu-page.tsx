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
const CHINESE_NAME_RE = /^[\u4e00-\u9fff\u3400-\u4dbf·]{2,20}$/;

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

    if (items.length === 0) { setError("\u8acb\u5148\u9078\u64c7\u81f3\u5c11\u4e00\u9805\u9910\u9ede\u3002"); return; }
    if (!CHINESE_NAME_RE.test(customerName.trim())) {
      setError("\u806f\u7d61\u4eba\u59d3\u540d\u70ba\u5fc5\u586b\uff0c\u4e14\u9808\u70ba 2\uff5e20 \u500b\u4e2d\u6587\u5b57\u3002");
      return;
    }
    if (orderType === "DELIVERY" && subtotal < DELIVERY_MIN_SUBTOTAL) {
      setError(`\u5317\u6e2f\u93ae\u5916\u9001\u9700\u6eff NT$${DELIVERY_MIN_SUBTOTAL}\uff08\u9084\u5dee NT$${remainingForDelivery}\uff09\u3002`);
      return;
    }
    if (!pickupDate || !effectiveSlot) {
      setError("\u8acb\u9078\u64c7\u9810\u7d04\u65e5\u671f\u8207 15 \u5206\u9418\u6642\u6bb5\uff08\u5f9e\u73fe\u5728\u8d77\u7b97 +15 \u5206\u9418\uff09\u3002");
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
      if (!res.ok) { setError(data.error || "\u5efa\u7acb\u8a02\u55ae\u5931\u6557\uff0c\u8acb\u7a0d\u5f8c\u518d\u8a66\u3002"); return; }
      setCreatedOrder(data);
      setLastOrderId(String(data.order.id));
      try { window.localStorage.setItem(LAST_ORDER_STORAGE_KEY, String(data.order.id)); } catch {}
      setIsCartOpen(false);
      clear();
    } catch {
      setError("\u7db2\u8def\u9023\u7dda\u7570\u5e38\uff0c\u8acb\u7a0d\u5f8c\u518d\u8a66\u3002");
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
              <span>\u8cfc\u7269\u8eca</span>
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-seal px-1.5 text-[11px] font-bold text-white tabular-nums">{cartCount}</span>
            </button>
            <Link href="/admin" className="rounded-sm border border-line px-3 py-2 text-xs text-ink-muted hover:bg-paper-deep hover:text-ink">\u5e97\u5bb6\u5f8c\u53f0</Link>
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
                  <h2 className="font-serif-title mt-1 text-xl font-bold">\u8a02\u55ae\u5df2\u5efa\u7acb\uff08#{createdOrder.order.id}\uff09</h2>
                </div>
                <div className="flex items-center gap-2">
                  <Link href={`/orders/${createdOrder.order.id}`}><Button type="button" variant="seal" size="sm">\u8ffd\u8e64\u8a02\u55ae\u9032\u5ea6</Button></Link>
                  <Button type="button" variant="outline" size="sm" onClick={handleCopySummary}>{copied ? "\u5df2\u8907\u88fd\u660e\u7d30" : "\u8907\u88fd\u8a02\u55ae\u660e\u7d30"}</Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setCreatedOrder(null)}>\u95dc\u9589</Button>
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
            <span className="text-xs font-medium text-ink-muted">\u53d6\u9910\u65b9\u5f0f\uff1a</span>
            <button type="button" onClick={() => setOrderType("PICKUP")} className={`rounded-sm px-3 py-1.5 text-xs font-medium ${orderType === "PICKUP" ? "bg-seal text-white" : "border border-line bg-paper text-ink"}`}>\u81ea\u53d6\uff08\u514d\u904b\uff09</button>
            <button type="button" onClick={() => setOrderType("DELIVERY")} className={`rounded-sm px-3 py-1.5 text-xs font-medium ${orderType === "DELIVERY" ? "bg-seal text-white" : "border border-line bg-paper text-ink"}`}>\u5317\u6e2f\u5916\u9001\uff08\u6eff NT$300 \u514d\u904b\uff09</button>
          </div>
          <div className="w-full sm:w-64"><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="\u641c\u5c0b\u9910\u9ede\u540d\u7a31..." /></div>
        </div>

        <div className="mb-6 flex flex-wrap gap-2">
          <button type="button" onClick={() => setActiveCategoryId("ALL")} className={`rounded-sm px-3 py-1.5 text-xs font-medium ${activeCategoryId === "ALL" ? "bg-ink text-paper" : "border border-line bg-paper text-ink-muted"}`}>\u5168\u90e8\u9910\u9ede</button>
          {categories.map((cat) => (
            <button key={cat.id} type="button" onClick={() => setActiveCategoryId(cat.id)} className={`rounded-sm px-3 py-1.5 text-xs font-medium ${activeCategoryId === cat.id ? "bg-ink text-paper" : "border border-line bg-paper text-ink-muted"}`}>{cat.name}</button>
          ))}
        </div>

        <section className="space-y-8">
          {filteredCategories.map((category) => (
            <div key={category.id}>
              <div className="mb-3 flex items-baseline justify-between border-b border-line pb-2">
                <h2 className="font-serif-title text-xl font-bold tracking-[0.06em]">{category.name}</h2>
                <span className="text-xs text-ink-muted">{category.items.length} \u54c1</span>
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
                          <span className="rounded-sm bg-paper-deep px-2.5 py-1 text-xs text-ink-muted">\u5df2\u552e\u5b8c</span>
                        ) : cartItem ? (
                          <div className="flex items-center gap-1.5">
                            <button type="button" onClick={() => decrement(item.id)} className="h-8 w-8 rounded-sm border border-line text-sm">\u2212</button>
                            <span className="w-6 text-center text-sm font-medium tabular-nums">{cartItem.quantity}</span>
                            <button type="button" onClick={() => increment(item.id)} className="h-8 w-8 rounded-sm border border-seal bg-seal text-sm text-white">+</button>
                          </div>
                        ) : (
                          <Button type="button" variant="outline" size="sm" onClick={() => addItem({ menuItemId: item.id, name: item.name, price: item.price })}>\u52a0\u5165</Button>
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
            <h2 className="font-serif-title text-base font-bold">\u8a02\u55ae\u8ffd\u8e64</h2>
            {lastOrderId && (<Link href={`/orders/${lastOrderId}`} className="text-xs font-medium text-seal underline underline-offset-2">\u67e5\u770b\u6700\u8fd1\u8a02\u55ae #{lastOrderId}</Link>)}
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="w-48"><Input value={trackOrderIdInput} onChange={(e) => setTrackOrderIdInput(e.target.value.replace(/\D/g, ""))} placeholder="\u8f38\u5165\u8a02\u55ae\u7de8\u865f\uff08\u4f8b 19\uff09" /></div>
            {trackOrderIdInput ? (
              <Link href={`/orders/${trackOrderIdInput}`}><Button type="button" variant="outline" size="sm">\u67e5\u8a62\u9032\u5ea6</Button></Link>
            ) : (
              <Button type="button" variant="outline" size="sm" disabled>\u67e5\u8a62\u9032\u5ea6</Button>
            )}
          </div>
        </section>
      </main>

      <button type="button" onClick={() => setIsCartOpen(true)} className="fixed bottom-5 right-5 z-40 flex items-center gap-2.5 rounded-full bg-seal px-5 py-3.5 text-sm font-medium text-white shadow-lg">
        <span>\u8cfc\u7269\u8eca</span>
        <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-amber-300 px-1.5 text-xs font-bold text-ink tabular-nums">{cartCount}</span>
        <span className="text-xs opacity-90">{formatPrice(total)}</span>
      </button>

      {isCartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={() => setIsCartOpen(false)}>
          <div className="flex h-full w-full max-w-md flex-col bg-paper shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div><p className="text-xs tracking-[0.2em] text-ink-muted">YOUR ORDER</p><h2 className="font-serif-title mt-0.5 text-xl font-bold">\u8cfc\u7269\u8eca / \u7d50\u5e33</h2></div>
              <button type="button" onClick={() => setIsCartOpen(false)} className="rounded-sm border border-line px-2.5 py-1 text-xs">\u95dc\u9589</button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {items.length === 0 ? (
                <p className="py-10 text-center text-sm text-ink-muted">\u5c1a\u672a\u9078\u64c7\u9910\u9ede\u3002</p>
              ) : (
                <div className="space-y-3">
                  {items.map((item) => (
                    <div key={item.menuItemId} className="flex items-center justify-between gap-3 border-b border-dashed border-line/80 pb-3 last:border-0">
                      <div><p className="text-sm font-medium">{item.name}</p><p className="text-xs text-ink-muted">{formatPrice(item.price)} \u00d7 {item.quantity}</p></div>
                      <div className="flex items-center gap-1.5">
                        <button type="button" onClick={() => decrement(item.menuItemId)} className="h-7 w-7 rounded-sm border border-line text-sm">\u2212</button>
                        <span className="w-6 text-center text-sm tabular-nums">{item.quantity}</span>
                        <button type="button" onClick={() => increment(item.menuItemId)} className="h-7 w-7 rounded-sm border border-seal bg-seal text-sm text-white">+</button>
                        <button type="button" onClick={() => removeItem(item.menuItemId)} className="ml-1 text-xs text-ink-muted underline">\u79fb\u9664</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="mt-5 border-t border-line pt-4 text-sm">
                <div className="flex justify-between py-1 text-ink-muted"><span>\u9910\u9ede\u5c0f\u8a08</span><span>{formatPrice(subtotal)}</span></div>
                <div className="flex justify-between py-1 text-ink-muted"><span>\u904b\u8cbb</span><span>{formatPrice(deliveryFee)}</span></div>
                <div className="mt-2 flex justify-between border-t border-line pt-3 text-base font-semibold"><span>\u7e3d\u8a08</span><span className="text-seal">{formatPrice(total)}</span></div>
                {isDeliveryBelowMin && <p className="mt-2 rounded-sm border border-amber-400/60 bg-amber-50 px-3 py-2 text-xs text-amber-900">\u5317\u6e2f\u93ae\u5916\u9001\u9700\u6eff NT${DELIVERY_MIN_SUBTOTAL}\uff0c\u9084\u5dee NT${remainingForDelivery}\u3002</p>}
              </div>
              <form onSubmit={handleSubmit} className="mt-5 border-t border-line pt-4 space-y-3">
                <Input label="\u806f\u7d61\u4eba\u59d3\u540d\uff08\u4e2d\u6587\uff09 *" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="\u8acb\u8f38\u5165\u4e2d\u6587\u59d3\u540d" required />
                <Input label="\u806f\u7d61\u96fb\u8a71 *" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="0912-345-678" required />
                {orderType === "DELIVERY" && (<Input label="\u5916\u9001\u5730\u5740 *" value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} placeholder="\u5317\u6e2f\u93ae\u8def\u540d\u3001\u9580\u724c\u3001\u6a13\u5c64" required />)}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink">\u9810\u7d04\u65e5\u671f *</label>
                    <select value={pickupDate} onChange={(e) => setPickupDate(e.target.value)} className="h-9 w-full rounded-sm border border-line bg-paper px-2.5 text-sm text-ink">
                      {dateOptions.map((d) => (<option key={d.value} value={d.value}>{d.label}</option>))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink">{orderType === "PICKUP" ? "\u53d6\u9910\u6642\u6bb5 *" : "\u9001\u9054\u6642\u6bb5 *"}</label>
                    <select value={effectiveSlot} onChange={(e) => setPickupSlot(e.target.value)} disabled={timeSlots.length === 0} className="h-9 w-full rounded-sm border border-line bg-paper px-2.5 text-sm text-ink">
                      {timeSlots.length === 0 ? (<option value="">\u4eca\u65e5\u5df2\u7121\u53ef\u9810\u7d04\u6642\u6bb5</option>) : (timeSlots.map((slot) => (<option key={slot} value={slot}>{slot}</option>)))}
                    </select>
                  </div>
                </div>
                <div><label className="mb-1 block text-xs font-medium text-ink">\u5099\u8a3b\uff08\u9078\u586b\uff09</label><textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="\u4f8b\u5982\uff1a\u4e0d\u8981\u8fa3\u3001\u9910\u5177\u5169\u4efd" rows={2} className="w-full rounded-sm border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-seal focus:outline-none" /></div>
                <p className="text-[11px] leading-5 text-ink-muted">{lineUserId ? "\u5df2\u81ea\u52d5\u5e36\u5165 LINE \u5e33\u865f\uff0c\u9001\u51fa\u5f8c\u5c07\u540c\u6b65\u901a\u77e5\u3002" : "\u672a\u5075\u6e2c\u5230 LINE \u5e33\u865f\uff0c\u4ecd\u53ef\u4ee5\u4e00\u822c\u7db2\u9801\u6a21\u5f0f\u9001\u51fa\u8a02\u55ae\u3002"}</p>
                {error && <p className="rounded-sm border border-seal/30 bg-[#fff6f5] px-3 py-2 text-sm text-seal">{error}</p>}
                <Button type="submit" variant="seal" className="w-full" disabled={isSubmitting || items.length === 0 || isDeliveryBelowMin || !effectiveSlot}>
                  {isSubmitting ? "\u9001\u51fa\u4e2d..." : `\u9001\u51fa\u8a02\u55ae\uff08${formatPrice(total)}\uff09`}
                </Button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}