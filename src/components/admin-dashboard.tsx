"use client";

import { useMemo, useState } from "react";
import type { OrderStatus, OrderType } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ORDER_STATUS_LABELS, ORDER_TYPE_LABELS, getAllowedNextStatuses } from "@/lib/order-status";

type OrderItemView = {
  id: number;
  menuItemId: number;
  name: string;
  price: number;
  quantity: number;
  subtotal: number;
};

type OrderView = {
  id: number;
  type: OrderType;
  status: OrderStatus;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string | null;
  pickupTime: string | null;
  note: string | null;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  lineUserId: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItemView[];
};

type CategoryView = {
  id: number;
  name: string;
  sortOrder: number;
  items: Array<{
    id: number;
    name: string;
    price: number;
    isAvailable: boolean;
    categoryId: number;
  }>;
};

function formatPrice(price: number) {
  return `NT$${price}`;
}

function formatDateTime(iso: string) {
  const d = new Date(iso);
  return new Intl.DateTimeFormat("zh-TW", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export function AdminDashboard({
  initialOrders,
  initialCategories,
  usingDefaultPasscode = false,
}: {
  initialOrders: OrderView[];
  initialCategories: CategoryView[];
  usingDefaultPasscode?: boolean;
}) {
  async function logout() {
    await fetch('/api/admin/logout', { method: 'POST' });
    window.location.href = '/admin/login';
  }
  const [orders, setOrders] = useState<OrderView[]>(initialOrders);
  const [categories, setCategories] = useState<CategoryView[]>(initialCategories);
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);
  const [busyMenuId, setBusyMenuId] = useState<number | null>(null);
  const [priceDrafts, setPriceDrafts] = useState<Record<number, string>>(() => {
    const entries: Array<[number, string]> = [];
    for (const c of initialCategories) for (const i of c.items) entries.push([i.id, String(i.price)]);
    return Object.fromEntries(entries);
  });
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const totalMenuItems = useMemo(() => categories.reduce((sum, c) => sum + c.items.length, 0), [categories]);

  async function refreshOrders() {
    // lightweight refresh by reloading page data would be simpler, but keep it local for now
    window.location.reload();
  }

  async function updateOrderStatus(orderId: number, status: OrderStatus) {
    setBusyOrderId(orderId);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = (await res.json()) as { order?: { id: number; status: OrderStatus; updatedAt: string }; error?: string };
      if (!res.ok || !data.order) {
        setError(data.error || "更新訂單狀態失敗。");
        return;
      }
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: data.order!.status, updatedAt: data.order!.updatedAt } : o)));
      setMessage(`訂單 #${orderId} 狀態已更新為「${ORDER_STATUS_LABELS[data.order.status]}」。`);
    } catch {
      setError("更新訂單狀態時發生網路錯誤。");
    } finally {
      setBusyOrderId(null);
    }
  }

  async function patchMenuItem(menuItemId: number, payload: { isAvailable?: boolean; price?: number }) {
    setBusyMenuId(menuItemId);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/menu-items/${menuItemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { item?: { id: number; price: number; isAvailable: boolean }; error?: string };
      if (!res.ok || !data.item) {
        setError(data.error || "更新餐點失敗。");
        return;
      }
      setCategories((prev) =>
        prev.map((c) => ({
          ...c,
          items: c.items.map((i) => (i.id === menuItemId ? { ...i, price: data.item!.price, isAvailable: data.item!.isAvailable } : i)),
        })),
      );
      setPriceDrafts((prev) => ({ ...prev, [menuItemId]: String(data.item!.price) }));
      setMessage(`餐點已更新（#${menuItemId}）。`);
    } catch {
      setError("更新餐點時發生網路錯誤。");
    } finally {
      setBusyMenuId(null);
    }
  }

  return (
    <div className="paper-texture min-h-screen bg-paper text-ink">
      <header className="border-b border-line/80 bg-paper/95">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs tracking-[0.25em] text-seal">FOODIE ADMIN</p>
              <h1 className="font-serif-title mt-2 text-3xl font-bold tracking-[0.06em]">富地食堂後台</h1>
              <p className="mt-2 text-sm text-ink-muted">訂單管理 / 餐點上下架 / 價格調整</p>
            </div>
            <div className="flex items-center gap-2">
              <a href="/" className="rounded-sm border border-line bg-card px-3 py-2 text-sm text-ink-muted hover:bg-paper-deep">回前台</a>
              <Button variant="outline" onClick={refreshOrders}>重新整理</Button>
              <Button variant="ghost" onClick={logout}>登出</Button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-8 px-4 py-6 sm:px-6">
        {usingDefaultPasscode && <div className="rounded-sm border border-line bg-paper-deep/60 px-4 py-3 text-xs leading-5 text-ink-muted">開發模式提示：目前未設定 <code>ADMIN_PASSCODE</code>，後台預設通關碼為 <code>admin</code>。正式環境請設定環境變數。</div>}
        {message && <div className="rounded-sm border border-line bg-[#f6fbf4] px-4 py-3 text-sm text-ink">{message}</div>}
        {error && <div className="rounded-sm border border-seal/30 bg-[#fff6f5] px-4 py-3 text-sm text-seal">{error}</div>}

        <section>
          <div className="mb-4 flex items-center gap-3">
            <h2 className="font-serif-title text-2xl font-bold tracking-[0.05em]">訂單列表</h2>
            <div className="h-px flex-1 bg-line" />
            <span className="text-sm text-ink-muted">最近 {orders.length} 筆</span>
          </div>

          <div className="space-y-4">
            {orders.length === 0 ? (
              <Card><CardContent className="py-8 text-center text-sm text-ink-muted">目前尚無訂單。</CardContent></Card>
            ) : (
              orders.map((order) => {
                const nextStatuses = getAllowedNextStatuses(order.type, order.status);
                return (
                  <Card key={order.id} className="overflow-hidden">
                    <CardHeader className="bg-card/60">
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-serif-title text-xl font-bold">訂單 #{order.id}</p>
                            <span className="rounded-sm border border-line bg-paper px-2 py-0.5 text-xs text-ink-muted">{ORDER_TYPE_LABELS[order.type]}</span>
                            <span className="rounded-sm border border-seal/30 bg-[#fff8f6] px-2 py-0.5 text-xs text-seal">{ORDER_STATUS_LABELS[order.status]}</span>
                          </div>
                          <p className="text-xs text-ink-muted">建立：{formatDateTime(order.createdAt)}｜更新：{formatDateTime(order.updatedAt)}</p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {nextStatuses.length === 0 ? (
                            <span className="text-sm text-ink-muted">此訂單已是終止狀態</span>
                          ) : (
                            nextStatuses.map((status) => (
                              <Button
                                key={status}
                                variant={status === "CANCELLED" ? "outline" : "seal"}
                                size="sm"
                                disabled={busyOrderId === order.id}
                                onClick={() => updateOrderStatus(order.id, status)}
                              >
                                {busyOrderId === order.id ? "更新中..." : `轉為${ORDER_STATUS_LABELS[status]}`}
                              </Button>
                            ))
                          )}
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="py-4">
                      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
                        <div className="space-y-1 text-sm">
                          <p><span className="text-ink-muted">聯絡人：</span>{order.customerName}</p>
                          <p><span className="text-ink-muted">電話：</span>{order.customerPhone}</p>
                          {order.type === "PICKUP" ? (
                            <p><span className="text-ink-muted">預計取餐時間：</span>{order.pickupTime || "-"}</p>
                          ) : (
                            <p><span className="text-ink-muted">外送地址：</span>{order.deliveryAddress || "-"}</p>
                          )}
                          <p><span className="text-ink-muted">備註：</span>{order.note || "-"}</p>
                          <p><span className="text-ink-muted">lineUserId：</span>{order.lineUserId || "-"}</p>
                        </div>
                        <div className="rounded-sm border border-line bg-paper/60 p-4">
                          <p className="mb-2 text-sm font-medium">品項快照</p>
                          <div className="space-y-1 text-sm">
                            {order.items.map((item) => (
                              <div key={item.id} className="flex items-start justify-between gap-3">
                                <span className="text-ink-muted">{item.name} x{item.quantity} <span className="text-xs">(@{formatPrice(item.price)})</span></span>
                                <span>{formatPrice(item.subtotal)}</span>
                              </div>
                            ))}
                          </div>
                          <div className="mt-3 border-t border-line pt-3 text-sm">
                            <div className="flex justify-between text-ink-muted"><span>餐點小計</span><span>{formatPrice(order.subtotal)}</span></div>
                            <div className="flex justify-between text-ink-muted"><span>運費</span><span>{formatPrice(order.deliveryFee)}</span></div>
                            <div className="mt-1 flex justify-between font-semibold"><span>總金額</span><span className="text-seal">{formatPrice(order.totalAmount)}</span></div>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })
            )}
          </div>
        </section>

        <section>
          <div className="mb-4 flex items-center gap-3">
            <h2 className="font-serif-title text-2xl font-bold tracking-[0.05em]">餐點管理</h2>
            <div className="h-px flex-1 bg-line" />
            <span className="text-sm text-ink-muted">{categories.length} 分類 / {totalMenuItems} 品項</span>
          </div>

          <div className="space-y-5">
            {categories.map((category) => (
              <Card key={category.id}>
                <CardHeader className="py-3">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-serif-title text-lg font-bold tracking-[0.05em]">{category.name}</h3>
                    <span className="text-xs text-ink-muted">{category.items.length} 項</span>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="divide-y divide-line/70">
                    {category.items.map((item) => (
                      <div key={item.id} className="grid gap-3 px-5 py-3 md:grid-cols-[1fr_auto_auto_auto] md:items-center">
                        <div>
                          <p className="font-medium text-ink">{item.name}</p>
                          <p className="text-xs text-ink-muted">ID: {item.id} {item.isAvailable ? "・上架中" : "・已下架"}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm text-ink-muted">價格</span>
                          <Input
                            className="w-28"
                            type="number"
                            min={0}
                            value={priceDrafts[item.id] ?? String(item.price)}
                            onChange={(e) => setPriceDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                          />
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busyMenuId === item.id}
                          onClick={() => {
                            const nextPrice = Number(priceDrafts[item.id]);
                            if (!Number.isInteger(nextPrice) || nextPrice < 0) {
                              setError("價格必須是 0 以上的整數。");
                              return;
                            }
                            patchMenuItem(item.id, { price: nextPrice });
                          }}
                        >
                          {busyMenuId === item.id ? "儲存中..." : "儲存價格"}
                        </Button>
                        <Button
                          variant={item.isAvailable ? "outline" : "seal"}
                          size="sm"
                          disabled={busyMenuId === item.id}
                          onClick={() => patchMenuItem(item.id, { isAvailable: !item.isAvailable })}
                        >
                          {item.isAvailable ? "下架" : "上架"}
                        </Button>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}