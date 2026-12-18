"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type TabKey = "orders" | "inventory" | "revenue" | "history";

interface OrderItemRow {
  id: string;
  nameSnapshot: string;
  priceSnapshot: number;
  quantity: number;
}

interface OrderRow {
  id: string;
  orderNumber: string;
  type: "PICKUP" | "DELIVERY";
  status: "PENDING" | "ACCEPTED" | "COMPLETED" | "CANCELLED";
  customerName: string;
  customerPhone: string;
  deliveryAddress?: string | null;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  note?: string | null;
  createdAt: string;
  items: OrderItemRow[];
}

interface MenuItemRow {
  id: string;
  name: string;
  price: number;
  isAvailable: boolean;
  category?: { id: string; name: string } | null;
}

interface BlockedPhoneRow {
  id: string;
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

const STATUS_LABEL: Record<OrderRow["status"], string> = {
  PENDING: "待接單",
  ACCEPTED: "製作中",
  COMPLETED: "已完成",
  CANCELLED: "已取消",
};

export function AdminDashboard() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabKey>("orders");
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItemRow[]>([]);
  const [blockedPhones, setBlockedPhones] = useState<BlockedPhoneRow[]>([]);
  const [revenue, setRevenue] = useState<RevenueSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cleanupMsg, setCleanupMsg] = useState<string | null>(null);
  const [newPhone, setNewPhone] = useState("");
  const [newReason, setNewReason] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});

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

      if (ordersRes.status === 401 || revRes.status === 401) {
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
        const list: MenuItemRow[] = Array.isArray(d.items) ? d.items : Array.isArray(d) ? d : [];
        setMenuItems(list);
        const drafts: Record<string, string> = {};
        for (const item of list) drafts[item.id] = String(item.price);
        setPriceDrafts(drafts);
      }
      if (blockRes.ok) {
        const d = await blockRes.json();
        setBlockedPhones(Array.isArray(d.phones) ? d.phones : Array.isArray(d) ? d : []);
      }
    } catch {
      setError("載入後台資料失敗，請稍後再試");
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
    () => orders.filter((o) => o.status === "PENDING" || o.status === "ACCEPTED"),
    [orders],
  );
  const historyOrders = useMemo(
    () => orders.filter((o) => o.status === "COMPLETED" || o.status === "CANCELLED"),
    [orders],
  );
  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const item of menuItems) {
      if (item.category?.name) set.add(item.category.name);
    }
    return ["ALL", ...Array.from(set)];
  }, [menuItems]);
  const filteredMenu = useMemo(
    () => (categoryFilter === "ALL" ? menuItems : menuItems.filter((m) => m.category?.name === categoryFilter)),
    [menuItems, categoryFilter],
  );

  async function updateOrderStatus(id: string, status: OrderRow["status"]) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/orders/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (res.ok) await loadAll();
    } finally {
      setBusyId(null);
    }
  }

  async function toggleAvailability(item: MenuItemRow) {
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/admin/menu-items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isAvailable: !item.isAvailable }),
      });
      if (res.ok) await loadAll();
    } finally {
      setBusyId(null);
    }
  }

  async function savePrice(item: MenuItemRow) {
    const nextPrice = Number(priceDrafts[item.id]);
    if (!Number.isFinite(nextPrice) || nextPrice < 0) return;
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/admin/menu-items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ price: nextPrice }),
      });
      if (res.ok) await loadAll();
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
        setCleanupMsg(`已清理 ${data.deletedCount ?? 0} 筆 30 天前訂單`);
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
    try {
      const res = await fetch("/api/admin/blocked-phones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: newPhone.trim(), reason: newReason.trim() || undefined }),
      });
      if (res.ok) {
        setNewPhone("");
        setNewReason("");
        await loadAll();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleUnblockPhone(id: string) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/blocked-phones?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (res.ok) await loadAll();
    } finally {
      setBusyId(null);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.push("/admin/login");
  }

  return (
    <div className="min-h-screen bg-stone-50 px-4 py-6 text-stone-900">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-4 shadow-sm">
          <div>
            <h1 className="text-xl font-bold">管理後台</h1>
            <p className="text-xs text-stone-500">預設顯示即時訂單，可切換庫存管理、營業額與歷史訂單</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => void loadAll()} className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm hover:bg-stone-100">重新整理</button>
            <button onClick={() => void handleLogout()} className="rounded-lg bg-stone-900 px-3 py-1.5 text-sm text-white hover:bg-stone-800">登出</button>
          </div>
        </header>

        <nav className="flex flex-wrap gap-2">
          {([
            ["orders", `即時訂單 (${activeOrders.length})`],
            ["inventory", `庫存管理 (${menuItems.length})`],
            ["revenue", "營業額"],
            ["history", `歷史訂單 (${historyOrders.length})`],
          ] as [TabKey, string][]).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition ${activeTab === key ? "bg-amber-600 text-white" : "border border-stone-200 bg-white text-stone-700 hover:bg-stone-100"}`}
            >
              {label}
            </button>
          ))}
        </nav>

        {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        {loading && <div className="rounded-lg border border-stone-200 bg-white p-6 text-sm text-stone-500">載入中...</div>}

        {!loading && activeTab === "orders" && (
          <section className="space-y-6">
            <div className="space-y-3">
              <h2 className="text-base font-semibold">即時訂單</h2>
              {activeOrders.length === 0 ? (
                <div className="rounded-xl border border-stone-200 bg-white p-6 text-sm text-stone-500">目前沒有進行中的訂單</div>
              ) : (
                activeOrders.map((order) => (
                  <div key={order.id} className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold">#{order.orderNumber}</span>
                        <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800">{STATUS_LABEL[order.status]}</span>
                        <span className="ml-2 text-xs text-stone-500">{order.type === "DELIVERY" ? "外送" : "自取"} · {order.customerName} · {order.customerPhone}</span>
                      </div>
                      <div className="font-semibold">NT${order.totalAmount}</div>
                    </div>
                    <ul className="text-sm text-stone-700 space-y-1">
                      {order.items.map((it) => (
                        <li key={it.id}>{it.nameSnapshot} × {it.quantity}（NT${it.priceSnapshot}）</li>
                      ))}
                    </ul>
                    <div className="flex flex-wrap gap-2">
                      {order.status === "PENDING" && (
                        <button disabled={busyId === order.id} onClick={() => void updateOrderStatus(order.id, "ACCEPTED")} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs text-white">接單</button>
                      )}
                      <button disabled={busyId === order.id} onClick={() => void updateOrderStatus(order.id, "COMPLETED")} className="rounded-lg bg-stone-900 px-3 py-1.5 text-xs text-white">完成</button>
                      <button disabled={busyId === order.id} onClick={() => void updateOrderStatus(order.id, "CANCELLED")} className="rounded-lg border border-red-300 px-3 py-1.5 text-xs text-red-700">取消</button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm space-y-3">
              <h3 className="text-sm font-semibold">棄單電話黑名單</h3>
              <form onSubmit={(e) => void handleBlockPhone(e)} className="flex flex-wrap gap-2">
                <input value={newPhone} onChange={(e) => setNewPhone(e.target.value)} placeholder="電話號碼" className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm" />
                <input value={newReason} onChange={(e) => setNewReason(e.target.value)} placeholder="備註原因（選填）" className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm" />
                <button disabled={busyId === "block"} className="rounded-lg bg-red-600 px-3 py-1.5 text-sm text-white">加入黑名單</button>
              </form>
              <div className="divide-y divide-stone-100 text-sm">
                {blockedPhones.map((b) => (
                  <div key={b.id} className="flex items-center justify-between py-2">
                    <span>{b.phone} {b.reason ? `— ${b.reason}` : ""}</span>
                    <button disabled={busyId === b.id} onClick={() => void handleUnblockPhone(b.id)} className="text-xs text-red-600 hover:underline">解除</button>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {!loading && activeTab === "inventory" && (
          <section className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded-full px-3 py-1 text-xs ${categoryFilter === cat ? "bg-stone-900 text-white" : "border border-stone-300 bg-white"}`}
                >
                  {cat === "ALL" ? "全部分類" : cat}
                </button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredMenu.map((item) => (
                <div key={item.id} className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold">{item.name}</div>
                      <div className="text-xs text-stone-500">{item.category?.name ?? "未分類"}</div>
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-xs ${item.isAvailable ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>
                      {item.isAvailable ? "供應中" : "已售完"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      value={priceDrafts[item.id] ?? String(item.price)}
                      onChange={(e) => setPriceDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                      className="w-24 rounded-lg border border-stone-300 px-2 py-1 text-sm"
                    />
                    <button disabled={busyId === item.id} onClick={() => void savePrice(item)} className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs hover:bg-stone-100">存價</button>
                    <button disabled={busyId === item.id} onClick={() => void toggleAvailability(item)} className="ml-auto rounded-lg bg-stone-900 px-2.5 py-1 text-xs text-white">
                      {item.isAvailable ? "標記售完" : "恢復供應"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {!loading && activeTab === "revenue" && (
          <section className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm">
              <div className="text-xs text-stone-500">今日營業額</div>
              <div className="mt-1 text-2xl font-bold">NT${revenue?.today ?? 0}</div>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm">
              <div className="text-xs text-stone-500">近 7 天營業額</div>
              <div className="mt-1 text-2xl font-bold">NT${revenue?.last7Days ?? 0}</div>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm">
              <div className="text-xs text-stone-500">近 30 天營業額</div>
              <div className="mt-1 text-2xl font-bold">NT${revenue?.last30Days ?? 0}</div>
              <div className="mt-2 text-xs text-stone-500">自取 {revenue?.pickupCount ?? 0} 單 · 外送 {revenue?.deliveryCount ?? 0} 單 · 共 {revenue?.orderCount30Days ?? 0} 單</div>
            </div>
          </section>
        )}

        {!loading && activeTab === "history" && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-4 shadow-sm">
              <div>
                <h2 className="text-base font-semibold">歷史訂單與清理</h2>
                <p className="text-xs text-stone-500">清理 30 天前的歷史訂單以釋放空間</p>
              </div>
              <button disabled={busyId === "cleanup"} onClick={() => void handleCleanup30Days()} className="rounded-lg bg-amber-600 px-4 py-2 text-sm text-white hover:bg-amber-700">清理 30 天前訂單</button>
            </div>
            {cleanupMsg && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{cleanupMsg}</div>}
            <div className="space-y-2">
              {historyOrders.map((order) => (
                <div key={order.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white p-4 text-sm shadow-sm">
                  <div>
                    <span className="font-semibold">#{order.orderNumber}</span>
                    <span className="ml-2 rounded bg-stone-100 px-2 py-0.5 text-xs">{STATUS_LABEL[order.status]}</span>
                    <span className="ml-2 text-stone-500">{order.customerName} · {order.customerPhone}</span>
                  </div>
                  <div className="font-semibold">NT${order.totalAmount}</div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
