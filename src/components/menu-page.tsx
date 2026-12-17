"use client";

import { useEffect, useMemo, useState } from "react";
import type { OrderType } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatTodayBusinessHours, getBusinessHoursStatus } from "@/lib/business-hours";
import { getDeliveryFee } from "@/lib/pricing";
import { initLiff } from "@/lib/liff";
import { getCartCount, getCartSubtotal, useCartStore } from "@/store/cart-store";

type StoreInfo = {
  name: string;
  address: string;
  phone: string;
  businessHours: string;
  deliveryFee: number;
};

type MenuItemView = {
  id: number;
  name: string;
  description: string | null;
  price: number;
  imageUrl: string | null;
  isAvailable: boolean;
};

type CategoryView = {
  id: number;
  name: string;
  items: MenuItemView[];
};

type Props = {
  store: StoreInfo;
  categories: CategoryView[];
};

type OrderResult = {
  order: {
    id: number;
    type: OrderType;
    status?: string;
    subtotal: number;
    deliveryFee: number;
    totalAmount: number;
    customerName: string;
    customerPhone: string;
    deliveryAddress: string | null;
    pickupTime: string | null;
    note: string | null;
    lineUserId?: string | null;
    items: Array<{ id: number; name: string; price: number; quantity: number; subtotal: number }>;
  };
  summary: string;
  notification?: {
    channel: "line";
    event: "ORDER_CREATED" | "ORDER_STATUS_UPDATED";
    target: { lineUserId: string | null };
    text: string;
  };
};

function formatPrice(price: number) {
  return `NT$${price}`;
}

export function MenuPage({ store, categories }: Props) {
  const orderType = useCartStore((s) => s.orderType);
  const items = useCartStore((s) => s.items);
  const setOrderType = useCartStore((s) => s.setOrderType);
  const addItem = useCartStore((s) => s.addItem);
  const increment = useCartStore((s) => s.increment);
  const decrement = useCartStore((s) => s.decrement);
  const removeItem = useCartStore((s) => s.removeItem);
  const clear = useCartStore((s) => s.clear);

  const [activeCategoryId, setActiveCategoryId] = useState<number | "all">("all");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [pickupTime, setPickupTime] = useState("");
  const [note, setNote] = useState("");
  const [lineUserId, setLineUserId] = useState<string | null>(null);
  const [liffStatus, setLiffStatus] = useState<"idle" | "ready" | "disabled" | "error">("idle");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OrderResult | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const idFromQuery = params.get("lineUserId")?.trim();
    if (idFromQuery) setLineUserId(idFromQuery);

    let cancelled = false;
    (async () => {
      const liff = await initLiff();
      if (cancelled) return;
      if (!liff.enabled) {
        setLiffStatus(liff.error ? "error" : "disabled");
        return;
      }
      if (liff.lineUserId) {
        setLineUserId((prev) => prev || liff.lineUserId);
      }
      setLiffStatus("ready");
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const visibleCategories = useMemo(() => {
    if (activeCategoryId === "all") return categories;
    return categories.filter((c) => c.id === activeCategoryId);
  }, [categories, activeCategoryId]);

  const subtotal = getCartSubtotal(items);
  const deliveryFee = getDeliveryFee(orderType, store.deliveryFee);
  const total = subtotal + deliveryFee;
  const cartCount = getCartCount(items);
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const businessStatus = getBusinessHoursStatus(now ?? new Date("2000-01-01T00:00:00"));
  const todayHours = formatTodayBusinessHours(now ?? new Date());
  const businessStatusLabel = now ? businessStatus.label : "???????";
  const businessStatusMessage = now
    ? businessStatus.message
    : "?????????????????????";

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (items.length === 0) return setError("請先選擇餐點。");
    if (!customerName.trim()) return setError("請填寫聯絡人姓名。");
    if (!customerPhone.trim()) return setError("請填寫聯絡電話。");
    if (orderType === "DELIVERY" && !deliveryAddress.trim()) return setError("外送訂單請填寫外送地址。");
    if (orderType === "PICKUP" && !pickupTime.trim()) return setError("自取訂單請填寫預計取餐時間。");

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: orderType,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          deliveryAddress: orderType === "DELIVERY" ? deliveryAddress.trim() : undefined,
          pickupTime: orderType === "PICKUP" ? pickupTime.trim() : undefined,
          note: note.trim() || undefined,
          lineUserId: lineUserId || undefined,
          items: items.map((i) => ({ menuItemId: i.menuItemId, quantity: i.quantity })),
        }),
      });
      const data = (await res.json()) as OrderResult & { error?: string };
      if (!res.ok) {
        setError(data.error || "送出訂單失敗，請稍後再試。");
        return;
      }
      setResult(data);
      clear();
      setIsCartOpen(false);
      setNote("");
      setDeliveryAddress("");
      setPickupTime("");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("網路發生錯誤，請稍後再試。");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="paper-texture min-h-screen bg-paper text-ink">
      <header className="border-b border-line/80 bg-paper/95">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="mb-2 inline-flex items-center gap-2 text-xs tracking-[0.25em] text-seal">
                <span className="inline-block h-2 w-2 rounded-full bg-seal" />
                FOODIE ORDER
              </p>
              <h1 className="font-serif-title text-4xl font-bold tracking-[0.08em] text-ink sm:text-5xl">{store.name}</h1>
              <p className="mt-3 max-w-xl text-sm leading-7 text-ink-muted sm:text-base">手作餐點，現點現做。線上點餐支援自取與外送。</p>
            </div>
            <div className="rounded-sm border border-line bg-card/70 px-4 py-3 text-sm text-ink-muted">
              <p><span className="text-ink">地址：</span>{store.address}</p>
              <p className="mt-1"><span className="text-ink">電話：</span>{store.phone}</p>
              <p className="mt-1"><span className="text-ink">營業：</span>{store.businessHours}</p>
              <p className="mt-2 flex flex-wrap items-center gap-2">
                <span className={`inline-flex rounded-sm border px-2 py-0.5 text-xs ${now && businessStatus.isOpen ? "border-[#8ba37a] bg-[#f4f8f1] text-[#4f6a43]" : "border-line bg-paper-deep/60 text-ink-muted"}`}>
                  {businessStatusLabel}
                </span>
                <span className="text-xs text-ink-muted">今日 {todayHours}</span>
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="mb-6 rounded-sm border border-line bg-card/60 px-4 py-3 text-sm text-ink-muted">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p>
              <span className="font-medium text-ink">營業提醒：</span>
              {businessStatus.message}
            </p>
            <p className="text-xs text-ink-muted">三、六晚上休息（非營業時段仍可先送單，店家依實際狀況確認）</p>
          </div>
        </div>
        {result && (
          <Card className="mb-6 border-seal/30 bg-[#fff8f6]">
            <CardContent className="py-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs tracking-[0.2em] text-seal">ORDER RECEIVED</p>
                  <h2 className="font-serif-title mt-2 text-2xl font-bold text-ink">訂單建立成功 #{result.order.id}</h2>
                  <p className="mt-2 text-sm text-ink-muted">
                    取餐方式：{result.order.type === "PICKUP" ? "自取" : "外送"} ｜ 總金額 {formatPrice(result.order.totalAmount)}
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => setResult(null)}>關閉</Button>
              </div>

              <div className="mt-4 grid gap-4 border-t border-line/80 pt-4 md:grid-cols-2">
                <div className="space-y-2 text-sm">
                  <p><span className="text-ink-muted">訂單編號：</span>#{result.order.id}</p>
                  <p><span className="text-ink-muted">取餐方式：</span>{result.order.type === "PICKUP" ? "自取（PICKUP）" : "外送（DELIVERY）"}</p>
                  <p><span className="text-ink-muted">聯絡人：</span>{result.order.customerName}</p>
                  <p><span className="text-ink-muted">電話：</span>{result.order.customerPhone}</p>
                  {result.order.type === "DELIVERY" ? (
                    <p><span className="text-ink-muted">外送地址：</span>{result.order.deliveryAddress}</p>
                  ) : (
                    <p><span className="text-ink-muted">預計取餐時間：</span>{result.order.pickupTime}</p>
                  )}
                  {result.order.note && <p><span className="text-ink-muted">備註：</span>{result.order.note}</p>}
                </div>
                <div className="rounded-sm border border-line bg-paper/70 p-4">
                  <p className="mb-2 text-sm font-medium text-ink">品項明細</p>
                  <div className="space-y-1 text-sm">
                    {result.order.items.map((item) => (
                      <div key={item.id} className="flex justify-between gap-3">
                        <span className="text-ink-muted">{item.name} x{item.quantity}</span>
                        <span>{formatPrice(item.subtotal)}</span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 border-t border-line pt-3 text-sm">
                    <div className="flex justify-between text-ink-muted"><span>餐點小計</span><span>{formatPrice(result.order.subtotal)}</span></div>
                    <div className="flex justify-between text-ink-muted"><span>運費</span><span>{formatPrice(result.order.deliveryFee)}</span></div>
                    <div className="mt-1 flex justify-between font-semibold"><span>總金額</span><span className="text-seal">{formatPrice(result.order.totalAmount)}</span></div>
                  </div>
                </div>
              </div>

              <details className="mt-4">
                <summary className="cursor-pointer text-sm text-seal">查看訂單摘要（可供 LINE 串接）</summary>
                <pre className="mt-3 whitespace-pre-wrap rounded-sm border border-line bg-paper p-4 text-sm leading-7 text-ink">{result.summary}</pre>
              </details>
            </CardContent>
          </Card>
        )}

        <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
          <section>
            <div className="mb-5 flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs tracking-[0.2em] text-ink-muted">MENU</p>
                <h2 className="font-serif-title mt-1 text-2xl font-bold tracking-[0.06em]">今日菜單</h2>
              </div>
              <div className="inline-flex rounded-sm border border-line bg-card p-1">
                {(["PICKUP", "DELIVERY"] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setOrderType(type)}
                    className={`rounded-sm px-4 py-2 text-sm transition-colors ${orderType === type ? "bg-seal text-white" : "text-ink-muted hover:bg-paper-deep hover:text-ink"}`}
                  >
                    {type === "PICKUP" ? "自取" : "外送"}
                  </button>
                ))}
              </div>
            </div>

            <div className="mb-6 flex gap-2 overflow-x-auto pb-1">
              <Button variant={activeCategoryId === "all" ? "seal" : "outline"} size="sm" onClick={() => setActiveCategoryId("all")} className={activeCategoryId === "all" ? "" : "bg-card/60"}>
                全部
              </Button>
              {categories.map((cat) => (
                <Button
                  key={cat.id}
                  variant={activeCategoryId === cat.id ? "seal" : "outline"}
                  size="sm"
                  onClick={() => setActiveCategoryId(cat.id)}
                  className={`whitespace-nowrap ${activeCategoryId === cat.id ? "" : "bg-card/60"}`}
                >
                  {cat.name}
                </Button>
              ))}
            </div>

            <div className="space-y-8">
              {visibleCategories.map((category) => (
                <div key={category.id}>
                  <div className="mb-4 flex items-center gap-3">
                    <h3 className="font-serif-title text-xl font-bold tracking-[0.08em] text-ink">{category.name}</h3>
                    <div className="h-px flex-1 bg-line" />
                    <span className="text-xs tracking-[0.15em] text-ink-muted">{category.items.length} 品</span>
                  </div>
                  {category.items.length === 0 ? (
                    <p className="rounded-sm border border-dashed border-line px-4 py-6 text-sm text-ink-muted">此分類目前尚無品項。</p>
                  ) : (
                    <div className="divide-y divide-line/80 rounded-sm border border-line bg-card/50">
                      {category.items.map((item) => {
                        const cartItem = items.find((i) => i.menuItemId === item.id);
                        return (
                          <div key={item.id} className="flex items-start justify-between gap-4 px-4 py-4 sm:px-5">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-baseline gap-3">
                                <h4 className="font-serif-title text-lg font-semibold tracking-[0.04em] text-ink">{item.name}</h4>
                                {!item.isAvailable && <span className="text-xs text-ink-muted">（售完）</span>}
                              </div>
                              {item.description && <p className="mt-1 text-sm leading-6 text-ink-muted">{item.description}</p>}
                              <p className="mt-2 font-medium tracking-wide text-seal">{formatPrice(item.price)}</p>
                            </div>
                            <div className="shrink-0 pt-1">
                              {!item.isAvailable ? (
                                <span className="inline-block rounded-sm border border-line px-3 py-2 text-sm text-ink-muted">未供應</span>
                              ) : cartItem ? (
                                <div className="flex items-center gap-2">
                                  <Button variant="outline" size="sm" className="h-9 w-9 px-0" onClick={() => decrement(item.id)} aria-label={`減少 ${item.name}`}>−</Button>
                                  <span className="w-6 text-center text-sm font-medium">{cartItem.quantity}</span>
                                  <Button variant="seal" size="sm" className="h-9 w-9 px-0" onClick={() => increment(item.id)} aria-label={`增加 ${item.name}`}>+</Button>
                                </div>
                              ) : (
                                <Button variant="outline" className="border-seal text-seal hover:bg-seal hover:text-white" onClick={() => addItem({ menuItemId: item.id, name: item.name, price: item.price })}>
                                  加入
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          <aside className="lg:sticky lg:top-6 lg:self-start">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs tracking-[0.2em] text-ink-muted">YOUR ORDER</p>
                    <h2 className="font-serif-title mt-1 text-xl font-bold tracking-[0.06em]">購物車 / 結帳</h2>
                  </div>
                  <span className="rounded-sm bg-paper-deep px-2.5 py-1 text-xs text-ink-muted">{orderType === "PICKUP" ? "自取" : "外送"} / {cartCount} 件</span>
                </div>
              </CardHeader>

              <CardContent>
                {items.length === 0 ? (
                  <p className="py-6 text-center text-sm leading-7 text-ink-muted">尚未選擇餐點。<br />從左側菜單點「加入」開始點餐。</p>
                ) : (
                  <div className="space-y-3">
                    {items.map((item) => (
                      <div key={item.menuItemId} className="flex items-start justify-between gap-3 border-b border-dashed border-line/80 pb-3 last:border-0 last:pb-0">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-ink">{item.name}</p>
                          <p className="mt-1 text-xs text-ink-muted">{formatPrice(item.price)} × {item.quantity}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm text-ink">{formatPrice(item.price * item.quantity)}</span>
                          <button type="button" onClick={() => removeItem(item.menuItemId)} className="text-xs text-ink-muted underline underline-offset-2 hover:text-seal">移除</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>

              <div className="border-t border-line px-5 py-4 text-sm">
                <div className="flex justify-between py-1 text-ink-muted"><span>餐點小計</span><span>{formatPrice(subtotal)}</span></div>
                <div className="flex justify-between py-1 text-ink-muted"><span>運費{orderType === "DELIVERY" ? "（外送）" : "（自取）"}</span><span>{formatPrice(deliveryFee)}</span></div>
                <div className="mt-2 flex justify-between border-t border-line pt-3 text-base font-semibold text-ink"><span>總計</span><span className="text-seal">{formatPrice(total)}</span></div>
                                <p className="mt-2 text-xs text-ink-muted">
                  * 自取運費 NT$0；外送運費 NT$（由 server 端依店家設定計算）
                </p>
              </div>

              <form onSubmit={handleSubmit} className="border-t border-line px-5 py-4">
                <h3 className="mb-3 text-sm font-semibold tracking-[0.08em] text-ink">結帳資訊</h3>
                <div className="space-y-3">
                  <Input label="聯絡人姓名 *" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="您的姓名" required />
                  <Input label="聯絡電話 *" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="0912-345-678" required />
                  {orderType === "DELIVERY" ? (
                    <Input label="外送地址 *" value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} placeholder="路名、門牌、樓層" required />
                  ) : (
                    <Input label="預計取餐時間 *" value={pickupTime} onChange={(e) => setPickupTime(e.target.value)} placeholder="例如 12:30" required />
                  )}
                  <Textarea label="備註（選填）" value={note} onChange={(e) => setNote(e.target.value)} placeholder="例如：不要辣、餐具兩份" />
                  <Input label="LINE User ID（可選，LIFF/測試用）" value={lineUserId ?? ""} onChange={(e) => setLineUserId(e.target.value || null)} placeholder="LIFF 自動帶入或用 ?lineUserId= 測試" />
                </div>

                {error && <p className="mt-3 rounded-sm border border-seal/30 bg-[#fff6f5] px-3 py-2 text-sm text-seal">{error}</p>}

                <Button type="submit" variant="seal" className="mt-4 w-full" disabled={isSubmitting || items.length === 0}>
                  {isSubmitting ? "送出中..." : `送出訂單（${formatPrice(total)}）`}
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
            </Card>
          </aside>
        </div>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/95 p-3 backdrop-blur lg:hidden">
        <button type="button" onClick={() => setIsCartOpen((v) => !v)} className="flex w-full items-center justify-between rounded-sm bg-seal px-4 py-3 text-sm font-medium text-white">
          <span>{isCartOpen ? "收起購物車" : `查看購物車 / 結帳（${cartCount} 件）`}</span>
          <span>{formatPrice(total)}</span>
        </button>
      </div>

      {isCartOpen && (
        <div className="fixed inset-0 z-10 bg-black/20 lg:hidden" onClick={() => setIsCartOpen(false)}>
          <div className="absolute inset-x-0 bottom-[68px] max-h-[70vh] overflow-auto rounded-t-sm border-t border-line bg-paper p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-serif-title text-lg font-bold">購物車明細</h3>
              <span className="text-sm text-ink-muted">{orderType === "PICKUP" ? "自取" : "外送"}</span>
            </div>
            {items.length === 0 ? (
              <p className="py-4 text-sm text-ink-muted">尚未選擇餐點。</p>
            ) : (
              <div className="space-y-2">
                {items.map((item) => (
                  <div key={item.menuItemId} className="flex items-center justify-between gap-3 border-b border-line/70 pb-2 text-sm">
                    <div>
                      <p className="text-ink">{item.name}</p>
                      <p className="text-xs text-ink-muted">{formatPrice(item.price)} × {item.quantity}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => decrement(item.menuItemId)} className="h-8 w-8 rounded-sm border border-line">−</button>
                      <span className="w-4 text-center">{item.quantity}</span>
                      <button type="button" onClick={() => increment(item.menuItemId)} className="h-8 w-8 rounded-sm border border-seal bg-seal text-white">+</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-4 text-xs text-ink-muted">完整結帳欄位請在頁面表單區填寫後送出。</p>
          </div>
        </div>
      )}

      <div className="h-20 lg:hidden" />
    </div>
  );
}
