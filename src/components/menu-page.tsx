"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useCartStore } from "@/store/cart-store";
import { formatPrice, normalizeDeliveryFee } from "@/lib/pricing";
import { getBusinessHoursStatus } from "@/lib/business-hours";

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

interface MenuPageProps {
  store: StoreConfigDTO;
  categories: CategoryDTO[];
}

interface OrderResponse {
  order: {
    id: number;
    type: "PICKUP" | "DELIVERY";
    status: string;
    totalAmount: number;
    note?: string | null;
  };
  summary: string;
  needsOwnerDeliveryConfirmation?: boolean;
  error?: string;
}

const BEIGANG_MIN_DELIVERY = 300;

export function MenuPage({ store, categories }: MenuPageProps) {
  const {
    items,
    orderType,
    setOrderType,
    addItem,
    updateQuantity,
    removeItem,
    clearCart,
  } = useCartStore();

  const [activeCategoryId, setActiveCategoryId] = useState<number | "ALL">("ALL");
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [pickupTime, setPickupTime] = useState("盡快");
  const [note, setNote] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [lineUserId] = useState<string | null>(() => {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("lineUserId")?.trim() || null;
});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [orderResult, setOrderResult] = useState<OrderResponse | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const id = params.get("lineUserId")?.trim();
    if (id) setLineUserId(id);
  }, []);

  const businessStatus = useMemo(
    () => getBusinessHoursStatus(new Date()),
    [],
  );

  const orderingMode = store.orderingMode ?? "OPEN";
  const isOrderingClosed = orderingMode !== "OPEN";

  const trimmedAddress = deliveryAddress.trim();
  const isBeigangDelivery =
    orderType === "DELIVERY" && trimmedAddress.includes("北港");
  const isOutsideBeigangDelivery =
    orderType === "DELIVERY" &&
    trimmedAddress.length > 0 &&
    !trimmedAddress.includes("北港");

  const cartCount = useMemo(
    () => items.reduce((sum, i) => sum + i.quantity, 0),
    [items],
  );
  const subtotal = useMemo(
    () => items.reduce((sum, i) => sum + i.price * i.quantity, 0),
    [items],
  );

  const belowBeigangMin = isBeigangDelivery && subtotal < BEIGANG_MIN_DELIVERY;
  const deliveryFee =
    orderType === "PICKUP"
      ? 0
      : isBeigangDelivery
        ? 0
        : normalizeDeliveryFee(store.deliveryFee);
  const total = subtotal + deliveryFee;

  const visibleCategories = useMemo(() => {
    if (activeCategoryId === "ALL") return categories;
    return categories.filter((c) => c.id === activeCategoryId);
  }, [categories, activeCategoryId]);

  const statusLabel =
    orderingMode === "PAUSED"
      ? "暫不接單"
      : orderingMode === "CLOSED"
        ? "休息中"
        : businessStatus.label;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    if (isOrderingClosed) {
      setSubmitError(
        orderingMode === "PAUSED"
          ? "店家目前暫不接單，請稍後再試。"
          : "店家目前休息中，暫時無法送出訂單。",
      );
      return;
    }
    if (items.length === 0) {
      setSubmitError("請先加入至少一項餐點。");
      return;
    }
    if (!customerName.trim() || !customerPhone.trim()) {
      setSubmitError("請填寫聯絡人姓名與手機號碼。");
      return;
    }
    if (orderType === "DELIVERY" && !trimmedAddress) {
      setSubmitError("外送訂單請填寫送達地址。");
      return;
    }
    if (orderType === "PICKUP" && !pickupTime.trim()) {
      setSubmitError("自取訂單請填寫預計取餐時間。");
      return;
    }
    if (belowBeigangMin) {
      setSubmitError(
        `北港鎮外送需滿 NT$${BEIGANG_MIN_DELIVERY}（還差 NT$${BEIGANG_MIN_DELIVERY - subtotal}）。`,
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: orderType,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          deliveryAddress: orderType === "DELIVERY" ? trimmedAddress : undefined,
          pickupTime: orderType === "PICKUP" ? pickupTime.trim() : undefined,
          note: note.trim() || undefined,
          lineUserId: lineUserId ?? undefined,
          website,
          items: items.map((i) => ({
            menuItemId: i.menuItemId,
            quantity: i.quantity,
          })),
        }),
      });

      const data = (await res.json()) as OrderResponse;
      if (!res.ok) {
        setSubmitError(data.error || "建立訂單失敗，請稍後再試。");
        return;
      }

      setOrderResult(data);
      clearCart();
      setNote("");
    } catch {
      setSubmitError("網路異常，建立訂單失敗。");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="paper-texture min-h-screen bg-paper pb-24 text-ink">
      <header className="sticky top-0 z-20 border-b border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/logo.png"
              alt={store.name}
              className="h-11 w-11 shrink-0 rounded-full border border-line bg-paper-deep object-cover"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-serif-title text-xl font-bold tracking-[0.08em]">
                  {store.name}
                </h1>
                <span
                  className={`rounded-sm px-2 py-0.5 text-xs ${
                    isOrderingClosed
                      ? "bg-seal text-white"
                      : "bg-paper-deep text-ink"
                  }`}
                >
                  {statusLabel}
                </span>
              </div>
              <p className="text-xs text-ink-muted">
                {store.address} · {store.businessHours}
                {store.statusNote ? ` · ${store.statusNote}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOrderType("PICKUP")}
              className={`rounded-sm px-3 py-1.5 text-xs font-medium ${
                orderType === "PICKUP"
                  ? "bg-seal text-white"
                  : "border border-line bg-paper text-ink-muted"
              }`}
            >
              自取
            </button>
            <button
              type="button"
              onClick={() => setOrderType("DELIVERY")}
              className={`rounded-sm px-3 py-1.5 text-xs font-medium ${
                orderType === "DELIVERY"
                  ? "bg-seal text-white"
                  : "border border-line bg-paper text-ink-muted"
              }`}
            >
              外送
            </button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDrawerOpen(true)}
            >
              購物車 ({cartCount})
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        {isOrderingClosed && (
          <div className="rounded-sm border border-seal/40 bg-[#fff6f5] px-4 py-3 text-sm text-seal">
            店家目前{statusLabel}
            {store.statusNote ? `：${store.statusNote}` : "，暫時無法送出訂單。"}
          </div>
        )}

        {orderResult && (
          <Card className="border-seal/50 bg-paper-deep/60">
            <CardHeader>
              <div className="flex items-center justify-between">
                <h2 className="font-serif-title text-lg font-bold text-seal">
                  訂單已送出（#{orderResult.order.id}）
                </h2>
                <button
                  type="button"
                  onClick={() => setOrderResult(null)}
                  className="text-xs text-ink-muted underline"
                >
                  關閉
                </button>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {orderResult.needsOwnerDeliveryConfirmation && (
                <p className="rounded-sm border border-amber-400/70 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                  此地址非雲林縣北港鎮，已標記為「待老闆確認外送與運費」，店家將與您聯繫。
                </p>
              )}
              <pre className="whitespace-pre-wrap rounded-sm border border-line bg-paper p-3 text-xs text-ink">
                {orderResult.summary}
              </pre>
            </CardContent>
          </Card>
        )}

        <nav className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveCategoryId("ALL")}
            className={`rounded-sm px-3 py-1.5 text-xs font-medium ${
              activeCategoryId === "ALL"
                ? "bg-ink text-paper"
                : "border border-line bg-paper text-ink-muted hover:text-ink"
            }`}
          >
            全部菜單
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
        </nav>

        <div className="space-y-8">
          {visibleCategories.map((cat) => (
            <section key={cat.id} className="space-y-3">
              <div className="flex items-baseline justify-between border-b border-line pb-2">
                <h2 className="font-serif-title text-xl font-bold tracking-[0.06em]">
                  {cat.name}
                </h2>
                <span className="text-xs text-ink-muted">{cat.items.length} 項</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {cat.items.map((item) => {
                  const inCart = items.find((i) => i.menuItemId === item.id);
                  return (
                    <Card key={item.id}>
                      <CardContent className="flex items-center justify-between gap-3 py-4">
                        <div className="flex min-w-0 items-center gap-3">
                          {item.imageUrl && (
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              className="h-16 w-16 shrink-0 rounded-sm border border-line bg-paper-deep object-cover"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-ink">
                              {item.name}
                            </p>
                            <p className="mt-0.5 text-xs font-semibold text-seal">
                              {formatPrice(item.price)}
                            </p>
                            {!item.isAvailable && (
                              <span className="mt-1 inline-block rounded-sm bg-paper-deep px-1.5 py-0.5 text-[11px] text-ink-muted">
                                已售完
                              </span>
                            )}
                          </div>
                        </div>

                        {!item.isAvailable ? (
                          <Button type="button" size="sm" variant="outline" disabled>
                            售完
                          </Button>
                        ) : inCart ? (
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                updateQuantity(item.id, inCart.quantity - 1)
                              }
                            >
                              -
                            </Button>
                            <span className="w-5 text-center text-xs font-semibold">
                              {inCart.quantity}
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="seal"
                              onClick={() =>
                                addItem({
                                  menuItemId: item.id,
                                  name: item.name,
                                  price: item.price,
                                })
                              }
                            >
                              +
                            </Button>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="seal"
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
            </section>
          ))}
        </div>
      </main>

      {/* 浮動購物車按鈕 */}
      <div className="fixed bottom-5 right-5 z-30">
        <Button
          type="button"
          variant="seal"
          onClick={() => setDrawerOpen(true)}
          className="shadow-lg"
        >
          購物車 · {cartCount} 件 · {formatPrice(subtotal)}
        </Button>
      </div>

      {/* 結帳抽屜 */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/40">
          <div className="flex h-full w-full max-w-md flex-col overflow-y-auto bg-paper p-5 text-ink shadow-2xl">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h2 className="font-serif-title text-lg font-bold">購物車與結帳</h2>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="text-xs text-ink-muted underline"
              >
                關閉
              </button>
            </div>

            <div className="mt-4 space-y-2.5 border-b border-line pb-4">
              {items.length === 0 ? (
                <p className="py-4 text-center text-sm text-ink-muted">
                  購物車目前沒有餐點。
                </p>
              ) : (
                items.map((item) => (
                  <div
                    key={item.menuItemId}
                    className="flex items-center justify-between gap-2 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{item.name}</p>
                      <p className="text-xs text-ink-muted">
                        {formatPrice(item.price)} × {item.quantity}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          updateQuantity(item.menuItemId, item.quantity - 1)
                        }
                        className="rounded-sm border border-line px-2 py-0.5 text-xs"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateQuantity(item.menuItemId, item.quantity + 1)
                        }
                        className="rounded-sm border border-line px-2 py-0.5 text-xs"
                      >
                        +
                      </button>
                      <button
                        type="button"
                        onClick={() => removeItem(item.menuItemId)}
                        className="text-xs text-seal underline"
                      >
                        移除
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-1.5 border-b border-line py-3 text-sm">
              <div className="flex justify-between">
                <span className="text-ink-muted">餐點小計</span>
                <span>{formatPrice(subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">
                  {orderType === "PICKUP"
                    ? "運費（自取）"
                    : isOutsideBeigangDelivery
                      ? "運費（北港鎮外待確認）"
                      : "運費（北港鎮滿 300 免運）"}
                </span>
                <span>{formatPrice(deliveryFee)}</span>
              </div>
              <div className="flex justify-between pt-1 text-base font-bold text-seal">
                <span>合計</span>
                <span>{formatPrice(total)}</span>
              </div>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
              <input
                type="text"
                name="website"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                className="hidden"
                tabIndex={-1}
                autoComplete="off"
              />

              <Input
                label="聯絡人姓名"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="王小明"
                required
              />
              <Input
                label="手機號碼"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="0912345678"
                required
              />

              {orderType === "DELIVERY" ? (
                <div className="space-y-1.5">
                  <Input
                    label="送達地址"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="雲林縣北港鎮..."
                    required
                  />
                  {belowBeigangMin && (
                    <p className="text-xs text-seal">
                      北港鎮外送需滿 NT${BEIGANG_MIN_DELIVERY}（還差 NT$
                      {BEIGANG_MIN_DELIVERY - subtotal}）。
                    </p>
                  )}
                  {isOutsideBeigangDelivery && (
                    <p className="rounded-sm border border-amber-400/70 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                      此地址非雲林縣北港鎮，不適用滿 NT$300 外送限制，送出後將由老闆確認是否外送及運費。
                    </p>
                  )}
                </div>
              ) : (
                <Input
                  label="預計取餐時間"
                  value={pickupTime}
                  onChange={(e) => setPickupTime(e.target.value)}
                  placeholder="例如：12:30 或 盡快"
                  required
                />
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-ink">
                  備註（選填）
                </label>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="例如：不要辣、餐具兩份"
                  rows={3}
                  className="w-full rounded-sm border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-seal"
                />
              </div>

              {submitError && (
                <p className="rounded-sm border border-seal/40 bg-[#fff6f5] px-3 py-2 text-xs text-seal">
                  {submitError}
                </p>
              )}

              <Button
                type="submit"
                variant="seal"
                className="w-full"
                disabled={submitting || isOrderingClosed || belowBeigangMin}
              >
                {submitting
                  ? "送出中..."
                  : isOrderingClosed
                    ? statusLabel
                    : belowBeigangMin
                      ? `北港外送需滿 NT$${BEIGANG_MIN_DELIVERY}`
                      : "送出訂單"}
              </Button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}