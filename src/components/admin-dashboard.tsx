"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatPrice } from "@/lib/pricing";

type TabKey = "orders" | "inventory" | "revenue" | "history";

interface OrderItemRow {
  id: number | string;
  name?: string;
  nameSnapshot?: string;
  price?: number;
  priceSnapshot?: number;
  quantity: number;
}

interface OrderRow {
  id: number | string;
  orderNumber?: string;
  type: "PICKUP" | "DELIVERY";
  status: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress?: string | null;
  pickupTime?: string | null;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  note?: string | null;
  createdAt: string;
  items: OrderItemRow[];
}

interface MenuItemRow {
  id: number;
  name: string;
  price: number;
  isAvailable: boolean;
  categoryId: number;
}

interface CategoryRow {
  id: number;
  name: string;
  items: MenuItemRow[];
}

interface BlockedPhoneRow {
  id: number | string;
  phone: string;
  reason?: string | null;
  createdAt: string;
}

interface RevenueSummary {
  today: number;
  last7Days: number;
  last30Days: number;
  pickupCount: number;
  deliveryCount: number;
  orderCount30Days: number;
}

const STATUS_LABEL: Record<string, string> = {
  PENDING: "待接單",
  PREPARING: "製作中",
  ACCEPTED: "製作中",
  READY: "待自取",
  OUT_FOR_DELIVERY: "外送中",
  COMPLETED: "已完成",
  CANCELLED: "已取消",
};

function getOrderItemName(item: OrderItemRow): string {
  return item.nameSnapshot ?? item.name ?? "餐點";
}

function getOrderItemPrice(item: OrderItemRow): number {
  return item.priceSnapshot ?? item.price ?? 0;
}

export function AdminDashboard() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabKey>("orders");
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [blockedPhones, setBlockedPhones] = useState<BlockedPhoneRow[]>([]);
  const [revenue, setRevenue] = useState<RevenueSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | number | null>(null);
  const [cleanupMsg, setCleanupMsg] = useState<string | null>(null);
  const [newPhone, setNewPhone] = useState("");
  const [newReason, setNewReason] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<number | "ALL">("ALL");
  const [priceDrafts, setPriceDrafts] = useState<Record<number, string>>({});

  const handleUnauthorized = useCallback(() => {
    router.push("/admin/login");
  }, [router]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ordersRes, revRes, menuRes, blockRes] = await Promise.all([
        fetch("/api/admin/orders", { cache: "no-store" }),
        fetch("/api/admin/revenue", { cache: "no-store" }),
        fetch("/api/admin/menu-items", { cache: "no-store" }),
        fetch("/api/admin/blocked-phones", { cache: "no-store" }),
      ]);

      if (ordersRes.status === 401 || revRes.status === 401 || menuRes.status === 401) {
        handleUnauthorized();
        return;
      }

      if (ordersRes.ok) {
        const d = await ordersRes.json();
        setOrders(Array.isArray(d.orders) ? d.orders : Array.isArray(d) ? d : []);
      }
      if (revRes.ok) {
        const d = await revRes.json();
        setRevenue(d.summary ?? d ?? null);
      }
      if (menuRes.ok) {
        const d = await menuRes.json();
        const cats: CategoryRow[] = Array.isArray(d.categories) ? d.categories : [];
        setCategories(cats);
        const drafts: Record<number, string> = {};
        for (const cat of cats) {
          for (const item of cat.items ?? []) {
            drafts[item.id] = String(item.price);
          }
        }
        setPriceDrafts(drafts);
      }
      if (blockRes.ok) {
        const d = await blockRes.json();
        const list = d.blockedPhones ?? d.phones ?? d.items ?? d;
        setBlockedPhones(Array.isArray(list) ? list : []);
      }
    } catch {
      setError("載入後台資料失敗，請稍後再試。");
    } finally {
      setLoading(false);
    }
  }, [handleUnauthorized]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (active) void loadAll();
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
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

  async function updateOrderStatus(id: number | string, status: string) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/orders/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "更新訂單狀態失敗。");
        return;
      }
      await loadAll();
    } finally {
      setBusyId(null);
    }
  }

  async function toggleAvailability(item: MenuItemRow) {
    setBusyId(item.id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/menu-items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isAvailable: !item.isAvailable }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "更新上下架狀態失敗。");
        return;
      }
      await loadAll();
    } finally {
      setBusyId(null);
    }
  }

  async function savePrice(item: MenuItemRow) {
    const nextPrice = Number(priceDrafts[item.id]);
    if (!Number.isInteger(nextPrice) || nextPrice < 0) {
      setError("價格必須為非負整數。");
      return;
    }
    setBusyId(item.id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/menu-items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ price: nextPrice }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "更新價格失敗。");
        return;
      }
      await loadAll();
    } finally {
      setBusyId(null);
    }
  }

  async function handleCleanup30Days() {
    setBusyId("cleanup");
    setCleanupMsg(null);
    try {
      const res = await fetch("/api/admin/orders/cleanup", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const count = data.deletedOrders ?? data.deletedCount ?? 0;
        setCleanupMsg(`已清理 ${count} 筆 30 天前訂單`);
        await loadAll();
      } else {
        setCleanupMsg(data.error ?? "清理失敗");
      }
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
        body: JSON.stringify({ phone: newPhone.trim(), reason: newReason.trim() || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "加入黑名單失敗。");
        return;
      }
      setNewPhone("");
      setNewReason("");
      await loadAll();
    } finally {
      setBusyId(null);
    }
  }

  async function handleUnblockPhone(id: number | string) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/blocked-phones?id=${encodeURIComponent(String(id))}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "解除封鎖失敗。");
        return;
      }
      await loadAll();
    } finally {
      setBusyId(null);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.push("/admin/login");
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="border-b border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <div className="flex items-center gap-3">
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
              <p className="mt-0.5 text-xs text-ink-muted">
                預設顯示即時訂單，可切換庫存管理、營業額與歷史訂單
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => void loadAll()}>
              重新整理
            </Button>
            <Button type="button" variant="seal" size="sm" onClick={() => void handleLogout()}>
              登出
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
       <section className="rounded-sm border border-line bg-paper p-4">
  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
    <div>
      <p className="text-xs tracking-[0.2em] text-ink-muted">STORE STATUS</p>
      <h2 className="font-serif-title text-lg font-bold">營業狀態操控</h2>
    </div>
    {storeStatusMsg && (
      <span className="text-xs text-ink-muted">{storeStatusMsg}</span>
    )}
  </div>
  <div className="flex flex-wrap items-center gap-2">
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
    <Input
      value={statusNote}
      onChange={(e) => setStatusNote(e.target.value)}
      placeholder="公告原因（例：晚餐已售完）"
      className="w-60"
    />
  </div>
</section>
```
        <nav className="flex flex-wrap gap-2">
          {([
            ["orders", `即時訂單 (${activeOrders.length})`],
            ["inventory", `庫存管理 (${totalMenuCount})`],
            ["revenue", "營業額"],
            ["history", `歷史訂單 (${historyOrders.length})`],
          ] as [TabKey, string][]).map(([key, label]) => (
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

        {error && (
          <div className="rounded-sm border border-seal/40 bg-[#fff6f5] px-4 py-3 text-sm text-seal">
            {error}
          </div>
        )}
        {loading && (
          <Card>
            <CardContent className="py-10 text-center text-sm text-ink-muted">
              載入後台資料中...
            </CardContent>
          </Card>
        )}

        {!loading && activeTab === "orders" && (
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
                activeOrders.map((order) => (
                  <Card key={order.id}>
                    <CardHeader>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-serif-title font-bold">
                            #{order.orderNumber ?? order.id}
                          </span>
                          <span className="rounded-sm bg-paper-deep px-2 py-0.5 text-xs text-ink">
                            {STATUS_LABEL[order.status] ?? order.status}
                          </span>
                          <span className="text-xs text-ink-muted">
                            {order.type === "DELIVERY" ? "外送" : "自取"} · {order.customerName} · {order.customerPhone}
                          </span>
                        </div>
                        <span className="text-sm font-semibold text-seal">
                          {formatPrice(order.totalAmount)}
                        </span>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <ul className="space-y-1 text-sm text-ink">
                        {order.items.map((it) => (
                          <li key={it.id}>
                            {getOrderItemName(it)} × {it.quantity}（{formatPrice(getOrderItemPrice(it))}）
                          </li>
                        ))}
                      </ul>
                      <div className="flex flex-wrap gap-2">
                        {order.status === "PENDING" && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busyId === order.id}
                            onClick={() => void updateOrderStatus(order.id, "PREPARING")}
                          >
                            接單製作
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="seal"
                          size="sm"
                          disabled={busyId === order.id}
                          onClick={() => void updateOrderStatus(order.id, "COMPLETED")}
                        >
                          標記完成
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busyId === order.id}
                          onClick={() => void updateOrderStatus(order.id, "CANCELLED")}
                        >
                          取消
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))
              )}
            </div>

            <Card>
              <CardHeader>
                <h3 className="font-serif-title text-base font-bold tracking-[0.06em]">
                  棄單電話黑名單
                </h3>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={(e) => void handleBlockPhone(e)} className="flex flex-wrap gap-2">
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
                  <Button type="submit" variant="seal" size="sm" disabled={busyId === "block"}>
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
                          {b.phone} {b.reason ? `— ${b.reason}` : ""}
                        </span>
                        <button
                          type="button"
                          disabled={busyId === b.id}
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
        )}

        {!loading && activeTab === "inventory" && (
          <section className="space-y-5">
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
                              disabled={busyId === item.id}
                              onClick={() => void savePrice(item)}
                            >
                              存價
                            </Button>
                            <Button
                              type="button"
                              variant={item.isAvailable ? "ghost" : "seal"}
                              size="sm"
                              disabled={busyId === item.id}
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
        )}

        {!loading && activeTab === "revenue" && (
          <section className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardContent className="py-5">
                <p className="text-xs tracking-[0.14em] text-ink-muted">今日營業額</p>
                <p className="font-serif-title mt-2 text-2xl font-bold text-seal">
                  {formatPrice(revenue?.today ?? 0)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="py-5">
                <p className="text-xs tracking-[0.14em] text-ink-muted">近 7 天營業額</p>
                <p className="font-serif-title mt-2 text-2xl font-bold text-seal">
                  {formatPrice(revenue?.last7Days ?? 0)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="py-5">
                <p className="text-xs tracking-[0.14em] text-ink-muted">近 30 天營業額</p>
                <p className="font-serif-title mt-2 text-2xl font-bold text-seal">
                  {formatPrice(revenue?.last30Days ?? 0)}
                </p>
                <p className="mt-2 text-xs text-ink-muted">
                  自取 {revenue?.pickupCount ?? 0} 單 · 外送 {revenue?.deliveryCount ?? 0} 單 · 共 {revenue?.orderCount30Days ?? 0} 單
                </p>
              </CardContent>
            </Card>
          </section>
        )}

        {!loading && activeTab === "history" && (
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
                  disabled={busyId === "cleanup"}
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
                          {STATUS_LABEL[order.status] ?? order.status}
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