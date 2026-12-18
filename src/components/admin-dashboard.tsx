"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type OrderingMode = "OPEN" | "PAUSED" | "CLOSED";

type StoreStatusDTO = {
  orderingMode?: OrderingMode | string;
  statusNote?: string | null;
};

type BlockedPhoneEntry = {
  id: number;
  phone: string;
  reason: string | null;
  noShowCount: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

type MenuItemStock = {
  id: number;
  name: string;
  price: number;
  isAvailable: boolean;
  categoryId: number;
};

type MenuCategoryStock = {
  id: number;
  name: string;
  items: MenuItemStock[];
};

type AdminOrderItem = {
  id: number;
  name: string;
  price: number;
  quantity: number;
  subtotal: number;
};

export type AdminOrder = {
  id: number;
  type: "PICKUP" | "DELIVERY" | string;
  status: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string | null;
  pickupTime: string | null;
  note: string | null;
  lineUserId?: string | null;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  createdAt: string;
  updatedAt?: string;
  items: AdminOrderItem[];
};

export type AdminDashboardProps = {
  initialOrders?: AdminOrder[];
  initialCategories?: unknown[];
  initialStoreStatus?: StoreStatusDTO | null;
  usingDefaultPasscode?: boolean;
};

const ORDER_STATUS_LABELS: Record<string, string> = {
  PENDING: "待確認",
  CONFIRMED: "已接單",
  PREPARING: "製作中",
  READY: "可取餐／配送中",
  OUT_FOR_DELIVERY: "外送中",
  COMPLETED: "已完成",
  CANCELLED: "已取消",
};

function normalizeOrderingMode(mode: unknown): OrderingMode {
  if (mode === "PAUSED" || mode === "CLOSED" || mode === "OPEN") {
    return mode;
  }
  return "OPEN";
}

async function parseJsonSafe<T>(res: Response): Promise<T | null> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export function AdminDashboard({
  initialOrders = [],
  initialStoreStatus = null,
  usingDefaultPasscode = false,
}: AdminDashboardProps) {
  const router = useRouter();

  const [orderingMode, setOrderingMode] = useState<OrderingMode>(
    normalizeOrderingMode(initialStoreStatus?.orderingMode),
  );
  const [statusNote, setStatusNote] = useState(
    initialStoreStatus?.statusNote ?? "",
  );
  const [storeStatusMsg, setStoreStatusMsg] = useState<string | null>(null);
  const [storeStatusError, setStoreStatusError] = useState<string | null>(null);
  const [savingStoreStatus, setSavingStoreStatus] = useState(false);

  const [orders, setOrders] = useState<AdminOrder[]>(initialOrders);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<number | null>(null);
  const [markingNoShowOrderId, setMarkingNoShowOrderId] = useState<
    number | null
  >(null);

  const [menuCategories, setMenuCategories] = useState<MenuCategoryStock[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuError, setMenuError] = useState<string | null>(null);
  const [togglingItemId, setTogglingItemId] = useState<number | null>(null);

  const [blockedPhones, setBlockedPhones] = useState<BlockedPhoneEntry[]>([]);
  const [blockedLoading, setBlockedLoading] = useState(false);
  const [blockedError, setBlockedError] = useState<string | null>(null);
  const [blockPhoneInput, setBlockPhoneInput] = useState("");
  const [blockReasonInput, setBlockReasonInput] = useState("");
  const [blockSubmitting, setBlockSubmitting] = useState(false);
  const [togglingBlockedId, setTogglingBlockedId] = useState<number | null>(
    null,
  );

  const handleUnauthorized = useCallback(() => {
    router.push("/admin/login");
  }, [router]);

  const fetchStoreStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/store-status", { cache: "no-store" });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await parseJsonSafe<{
        store?: StoreStatusDTO;
        orderingMode?: OrderingMode | string;
        statusNote?: string | null;
      }>(res);
      if (!res.ok || !data) return;

      const storeObj = data.store ?? data;
      setOrderingMode(normalizeOrderingMode(storeObj.orderingMode));
      setStatusNote(storeObj.statusNote ?? "");
    } catch {
      // 若尚未提供 GET 端點，保留初始值與手動切換能力
    }
  }, [handleUnauthorized]);

  const fetchOrders = useCallback(async () => {
    setOrdersLoading(true);
    setOrdersError(null);
    try {
      const res = await fetch("/api/admin/orders", { cache: "no-store" });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await parseJsonSafe<{
        orders?: AdminOrder[];
        error?: string;
      }>(res);
      if (!res.ok) {
        setOrdersError(
          data?.error || `無法載入訂單資料（HTTP ${res.status}）。`,
        );
        return;
      }
      if (data?.orders) {
        setOrders(data.orders);
      }
    } catch {
      setOrdersError("網路異常，無法載入訂單資料。");
    } finally {
      setOrdersLoading(false);
    }
  }, [handleUnauthorized]);

  const fetchMenuStock = useCallback(async () => {
    setMenuLoading(true);
    setMenuError(null);
    try {
      const res = await fetch("/api/admin/menu-items", { cache: "no-store" });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await parseJsonSafe<{
        categories?: MenuCategoryStock[];
        error?: string;
      }>(res);
      if (!res.ok) {
        setMenuError(data?.error || `無法載入菜單庫存（HTTP ${res.status}）。`);
        return;
      }
      setMenuCategories(data?.categories ?? []);
    } catch {
      setMenuError("網路異常，無法載入菜單庫存。");
    } finally {
      setMenuLoading(false);
    }
  }, [handleUnauthorized]);

  const fetchBlockedPhones = useCallback(async () => {
    setBlockedLoading(true);
    setBlockedError(null);
    try {
      const res = await fetch("/api/admin/blocked-phones", {
        cache: "no-store",
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await parseJsonSafe<{
        phones?: BlockedPhoneEntry[];
        blockedPhones?: BlockedPhoneEntry[];
        error?: string;
      }>(res);
      if (!res.ok) {
        setBlockedError(data?.error || `無法載入黑名單（HTTP ${res.status}）。`);
        return;
      }
      setBlockedPhones(data?.phones ?? data?.blockedPhones ?? []);
    } catch {
      setBlockedError("網路異常，無法載入黑名單。");
    } finally {
      setBlockedLoading(false);
    }
  }, [handleUnauthorized]);

  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      try {
        const statusRes = await fetch("/api/admin/store-status", {
          cache: "no-store",
        });
        if (cancelled) return;
        if (statusRes.status === 401) {
          router.push("/admin/login");
          return;
        }
        if (statusRes.ok) {
          const statusData = await parseJsonSafe<{
            store?: StoreStatusDTO;
            orderingMode?: OrderingMode | string;
            statusNote?: string | null;
          }>(statusRes);
          if (!cancelled && statusData) {
            const storeObj = statusData.store ?? statusData;
            setOrderingMode(normalizeOrderingMode(storeObj.orderingMode));
            setStatusNote(storeObj.statusNote ?? "");
          }
        }
      } catch {
        // 保留初始值
      }

      if (initialOrders.length === 0 && !cancelled) {
        setOrdersLoading(true);
        try {
          const ordersRes = await fetch("/api/admin/orders", {
            cache: "no-store",
          });
          if (cancelled) return;
          if (ordersRes.status === 401) {
            router.push("/admin/login");
            return;
          }
          const ordersData = await parseJsonSafe<{
            orders?: AdminOrder[];
            error?: string;
          }>(ordersRes);
          if (!cancelled) {
            if (!ordersRes.ok) {
              setOrdersError(
                ordersData?.error ||
                  `無法載入訂單資料（HTTP ${ordersRes.status}）。`,
              );
            } else if (ordersData?.orders) {
              setOrders(ordersData.orders);
            }
          }
        } catch {
          if (!cancelled) setOrdersError("網路異常，無法載入訂單資料。");
        } finally {
          if (!cancelled) setOrdersLoading(false);
        }
      }

      if (!cancelled) {
        setMenuLoading(true);
        try {
          const menuRes = await fetch("/api/admin/menu-items", {
            cache: "no-store",
          });
          if (cancelled) return;
          if (menuRes.status === 401) {
            router.push("/admin/login");
            return;
          }
          const menuData = await parseJsonSafe<{
            categories?: MenuCategoryStock[];
            error?: string;
          }>(menuRes);
          if (!cancelled) {
            if (!menuRes.ok) {
              setMenuError(
                menuData?.error ||
                  `無法載入菜單庫存（HTTP ${menuRes.status}）。`,
              );
            } else {
              setMenuCategories(menuData?.categories ?? []);
            }
          }
        } catch {
          if (!cancelled) setMenuError("網路異常，無法載入菜單庫存。");
        } finally {
          if (!cancelled) setMenuLoading(false);
        }
      }

      if (!cancelled) {
        setBlockedLoading(true);
        try {
          const blockedRes = await fetch("/api/admin/blocked-phones", {
            cache: "no-store",
          });
          if (cancelled) return;
          if (blockedRes.status === 401) {
            router.push("/admin/login");
            return;
          }
          const blockedData = await parseJsonSafe<{
            phones?: BlockedPhoneEntry[];
            blockedPhones?: BlockedPhoneEntry[];
            error?: string;
          }>(blockedRes);
          if (!cancelled) {
            if (!blockedRes.ok) {
              setBlockedError(
                blockedData?.error ||
                  `無法載入黑名單（HTTP ${blockedRes.status}）。`,
              );
            } else {
              setBlockedPhones(
                blockedData?.phones ?? blockedData?.blockedPhones ?? [],
              );
            }
          }
        } catch {
          if (!cancelled) setBlockedError("網路異常，無法載入黑名單。");
        } finally {
          if (!cancelled) setBlockedLoading(false);
        }
      }
    }

    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, [initialOrders.length, router]);

  async function handleSaveStoreStatus(nextMode: OrderingMode) {
    setStoreStatusMsg(null);
    setStoreStatusError(null);
    setSavingStoreStatus(true);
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
      const data = await parseJsonSafe<{
        store?: StoreStatusDTO;
        error?: string;
      }>(res);
      if (!res.ok) {
        setStoreStatusError(
          data?.error || `更新營業狀態失敗（HTTP ${res.status}）。`,
        );
        return;
      }
      setOrderingMode(
        normalizeOrderingMode(data?.store?.orderingMode ?? nextMode),
      );
      setStatusNote(data?.store?.statusNote ?? statusNote.trim());
      setStoreStatusMsg("已更新營業狀態");
    } catch {
      setStoreStatusError("網路異常，更新營業狀態失敗。");
    } finally {
      setSavingStoreStatus(false);
    }
  }

  async function handleUpdateOrderStatus(orderId: number, status: string) {
    setOrdersError(null);
    setUpdatingOrderId(orderId);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await parseJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setOrdersError(
          data?.error || `更新訂單狀態失敗（HTTP ${res.status}）。`,
        );
        return;
      }
      await fetchOrders();
    } catch {
      setOrdersError("網路異常，更新訂單狀態失敗。");
    } finally {
      setUpdatingOrderId(null);
    }
  }

  async function handleMarkNoShow(order: AdminOrder) {
    setBlockedError(null);
    setMarkingNoShowOrderId(order.id);
    try {
      const res = await fetch("/api/admin/blocked-phones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: order.customerPhone,
          reason: `訂單 #${order.id} 棄單／未取餐`,
          incrementNoShow: true,
          activateThreshold: 2,
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await parseJsonSafe<{ error?: string; message?: string }>(
        res,
      );
      if (!res.ok) {
        setBlockedError(data?.error || `記錄棄單失敗（HTTP ${res.status}）。`);
        return;
      }
      await fetchBlockedPhones();
    } catch {
      setBlockedError("網路異常，記錄棄單失敗。");
    } finally {
      setMarkingNoShowOrderId(null);
    }
  }

  async function handleToggleMenuItem(item: MenuItemStock) {
    setMenuError(null);
    setTogglingItemId(item.id);
    try {
      const res = await fetch("/api/admin/menu-items", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id,
          isAvailable: !item.isAvailable,
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await parseJsonSafe<{
        item?: MenuItemStock;
        error?: string;
      }>(res);
      if (!res.ok) {
        setMenuError(
          data?.error || `更新庫存狀態失敗（HTTP ${res.status}）。`,
        );
        return;
      }
      await fetchMenuStock();
    } catch {
      setMenuError("網路異常，更新庫存狀態失敗。");
    } finally {
      setTogglingItemId(null);
    }
  }

  async function handleAddBlockedPhone(e: React.FormEvent) {
    e.preventDefault();
    setBlockedError(null);
    setBlockSubmitting(true);
    try {
      const res = await fetch("/api/admin/blocked-phones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: blockPhoneInput,
          reason: blockReasonInput.trim() || undefined,
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await parseJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setBlockedError(
          data?.error || `加入黑名單失敗（HTTP ${res.status}）。`,
        );
        return;
      }
      setBlockPhoneInput("");
      setBlockReasonInput("");
      await fetchBlockedPhones();
    } catch {
      setBlockedError("網路異常，加入黑名單失敗。");
    } finally {
      setBlockSubmitting(false);
    }
  }

  async function handleToggleBlockedPhone(entry: BlockedPhoneEntry) {
    setBlockedError(null);
    setTogglingBlockedId(entry.id);
    try {
      const res = await fetch("/api/admin/blocked-phones", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: entry.id,
          isActive: !entry.isActive,
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = await parseJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setBlockedError(
          data?.error || `更新封鎖狀態失敗（HTTP ${res.status}）。`,
        );
        return;
      }
      await fetchBlockedPhones();
    } catch {
      setBlockedError("網路異常，更新封鎖狀態失敗。");
    } finally {
      setTogglingBlockedId(null);
    }
  }

  const modeBadgeText =
    orderingMode === "OPEN"
      ? "營業中"
      : orderingMode === "PAUSED"
        ? "暫不接單"
        : "休息中";

  return (
    <div className="min-h-screen bg-paper px-4 py-8 text-ink sm:px-6">
      <div className="mx-auto max-w-5xl space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <div>
            <p className="text-xs tracking-[0.22em] text-ink-muted">
              ADMIN DASHBOARD
            </p>
            <h1 className="font-serif-title mt-1 text-2xl font-bold tracking-[0.08em]">
              店家管理後台
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void fetchStoreStatus();
                void fetchOrders();
                void fetchMenuStock();
                void fetchBlockedPhones();
              }}
            >
              全部重新整理
            </Button>
          </div>
        </header>

        {usingDefaultPasscode && (
          <div className="rounded-sm border border-amber-400/70 bg-amber-50 px-4 py-3 text-xs text-amber-950">
            目前仍使用預設後台通關碼，建議於部署環境設定自訂的{" "}
            <code className="font-mono">ADMIN_PASSCODE</code>。
          </div>
        )}

        {/* 營業狀態操控區塊 */}
        <section>
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs tracking-[0.2em] text-ink-muted">
                    STORE STATUS
                  </p>
                  <h2 className="font-serif-title mt-1 text-xl font-bold tracking-[0.06em]">
                    營業狀態操控
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-sm px-2.5 py-1 text-xs font-medium ${
                      orderingMode === "OPEN"
                        ? "bg-emerald-700 text-white"
                        : "bg-seal text-white"
                    }`}
                  >
                    目前：{modeBadgeText}
                  </span>
                  {storeStatusMsg && (
                    <span className="text-xs text-ink-muted">
                      {storeStatusMsg}
                    </span>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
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
                  className="w-64"
                />
              </div>
              {storeStatusError && (
                <p className="rounded-sm border border-seal/30 bg-[#fff6f5] px-3 py-2 text-sm text-seal">
                  {storeStatusError}
                </p>
              )}
            </CardContent>
          </Card>
        </section>

        {/* 訂單管理區塊 */}
        <section>
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs tracking-[0.2em] text-ink-muted">
                    ORDERS
                  </p>
                  <h2 className="font-serif-title mt-1 text-xl font-bold tracking-[0.06em]">
                    即時訂單管理
                  </h2>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={ordersLoading}
                  onClick={() => void fetchOrders()}
                >
                  {ordersLoading ? "更新中..." : "重新整理訂單"}
                </Button>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {ordersError && (
                <p className="rounded-sm border border-seal/30 bg-[#fff6f5] px-3 py-2 text-sm text-seal">
                  {ordersError}
                </p>
              )}

              {ordersLoading && orders.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-muted">
                  載入訂單中...
                </p>
              ) : orders.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-muted">
                  目前尚無訂單紀錄。
                </p>
              ) : (
                <div className="space-y-3">
                  {orders.map((order) => (
                    <div
                      key={order.id}
                      className="rounded-sm border border-line bg-paper-deep/40 p-4 text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold tabular-nums">
                            #{order.id}
                          </span>
                          <span className="rounded-sm bg-ink px-2 py-0.5 text-xs text-paper">
                            {order.type === "DELIVERY" ? "外送" : "自取"}
                          </span>
                          <span className="rounded-sm border border-line bg-paper px-2 py-0.5 text-xs">
                            {ORDER_STATUS_LABELS[order.status] ?? order.status}
                          </span>
                          <span className="font-medium">
                            {order.customerName}
                          </span>
                          <span className="tabular-nums text-ink-muted">
                            {order.customerPhone}
                          </span>
                        </div>
                        <span className="font-semibold text-seal tabular-nums">
                          NT${order.totalAmount}
                        </span>
                      </div>

                      <div className="mt-2 space-y-1 text-xs text-ink-muted">
                        {order.type === "DELIVERY" && order.deliveryAddress && (
                          <p>地址：{order.deliveryAddress}</p>
                        )}
                        {order.type === "PICKUP" && order.pickupTime && (
                          <p>預計取餐：{order.pickupTime}</p>
                        )}
                        {order.note && <p>備註：{order.note}</p>}
                        <p>
                          品項：
                          {order.items
                            .map((i) => `${i.name} x${i.quantity}`)
                            .join("、")}
                        </p>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={updatingOrderId === order.id}
                          onClick={() =>
                            void handleUpdateOrderStatus(order.id, "PREPARING")
                          }
                        >
                          開始製作
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={updatingOrderId === order.id}
                          onClick={() =>
                            void handleUpdateOrderStatus(
                              order.id,
                              order.type === "DELIVERY"
                                ? "OUT_FOR_DELIVERY"
                                : "READY",
                            )
                          }
                        >
                          {order.type === "DELIVERY" ? "外送中" : "可取餐"}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={updatingOrderId === order.id}
                          onClick={() =>
                            void handleUpdateOrderStatus(order.id, "COMPLETED")
                          }
                        >
                          完成
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={updatingOrderId === order.id}
                          onClick={() =>
                            void handleUpdateOrderStatus(order.id, "CANCELLED")
                          }
                        >
                          取消
                        </Button>
                        <Button
                          type="button"
                          variant="seal"
                          size="sm"
                          disabled={markingNoShowOrderId === order.id}
                          onClick={() => void handleMarkNoShow(order)}
                        >
                          {markingNoShowOrderId === order.id
                            ? "記錄中..."
                            : "記棄單一次"}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </section>

        {/* 庫存管理區塊（今日已售完 / 恢復供應） */}
        <section>
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs tracking-[0.2em] text-ink-muted">
                    INVENTORY
                  </p>
                  <h2 className="font-serif-title mt-1 text-xl font-bold tracking-[0.06em]">
                    品項庫存管理（今日已售完）
                  </h2>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={menuLoading}
                  onClick={() => void fetchMenuStock()}
                >
                  {menuLoading ? "更新中..." : "重新整理庫存"}
                </Button>
              </div>
            </CardHeader>

            <CardContent className="space-y-5">
              {menuError && (
                <p className="rounded-sm border border-seal/30 bg-[#fff6f5] px-3 py-2 text-sm text-seal">
                  {menuError}
                </p>
              )}

              {menuLoading && menuCategories.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-muted">
                  載入品項庫存中...
                </p>
              ) : menuCategories.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-muted">
                  目前尚無品項資料。
                </p>
              ) : (
                menuCategories.map((cat) => (
                  <div key={cat.id} className="space-y-2">
                    <h3 className="border-b border-line pb-1 text-sm font-semibold text-ink">
                      {cat.name}
                    </h3>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {cat.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-sm border border-line bg-paper-deep/40 px-3 py-2.5 text-sm"
                        >
                          <div className="min-w-0">
                            <p
                              className={`truncate font-medium ${
                                item.isAvailable
                                  ? "text-ink"
                                  : "text-ink-muted line-through"
                              }`}
                            >
                              {item.name}
                            </p>
                            <p className="text-xs text-ink-muted tabular-nums">
                              NT${item.price} ·{" "}
                              {item.isAvailable ? "供應中" : "今日已售完"}
                            </p>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant={item.isAvailable ? "outline" : "seal"}
                            disabled={togglingItemId === item.id}
                            onClick={() => void handleToggleMenuItem(item)}
                          >
                            {togglingItemId === item.id
                              ? "更新中..."
                              : item.isAvailable
                                ? "設為售完"
                                : "恢復供應"}
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </section>

        {/* 棄單電話黑名單管理區塊 */}
        <section>
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs tracking-[0.2em] text-ink-muted">
                    ANTI-FRAUD
                  </p>
                  <h2 className="font-serif-title mt-1 text-xl font-bold tracking-[0.06em]">
                    棄單電話黑名單
                  </h2>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={blockedLoading}
                  onClick={() => void fetchBlockedPhones()}
                >
                  {blockedLoading ? "更新中..." : "重新整理"}
                </Button>
              </div>
            </CardHeader>

            <CardContent className="space-y-5">
              <form
                onSubmit={handleAddBlockedPhone}
                className="grid gap-3 rounded-sm border border-line bg-paper-deep/60 p-4 sm:grid-cols-[1fr_1.5fr_auto] sm:items-end"
              >
                <Input
                  label="手機號碼（09 開頭）"
                  value={blockPhoneInput}
                  onChange={(e) => setBlockPhoneInput(e.target.value)}
                  placeholder="0912-345-678"
                  required
                />
                <Input
                  label="封鎖原因（選填）"
                  value={blockReasonInput}
                  onChange={(e) => setBlockReasonInput(e.target.value)}
                  placeholder="例如：多次未取餐 / 惡意下單"
                />
                <Button type="submit" variant="seal" disabled={blockSubmitting}>
                  {blockSubmitting ? "封鎖中..." : "手動封鎖"}
                </Button>
              </form>

              {blockedError && (
                <p className="rounded-sm border border-seal/30 bg-[#fff6f5] px-3 py-2 text-sm text-seal">
                  {blockedError}
                </p>
              )}

              {blockedLoading && blockedPhones.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-muted">
                  載入黑名單中...
                </p>
              ) : blockedPhones.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-muted">
                  目前尚無黑名單紀錄。
                </p>
              ) : (
                <div className="divide-y divide-line rounded-sm border border-line">
                  {blockedPhones.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium tabular-nums text-ink">
                            {entry.phone}
                          </span>
                          <span
                            className={`rounded-sm px-2 py-0.5 text-xs ${
                              entry.isActive
                                ? "bg-seal text-white"
                                : "bg-paper-deep text-ink-muted"
                            }`}
                          >
                            {entry.isActive ? "封鎖中" : "已解除"}
                          </span>
                          <span className="text-xs tabular-nums text-ink-muted">
                            棄單 {entry.noShowCount} 次
                          </span>
                        </div>
                        {entry.reason && (
                          <p className="mt-1 text-xs text-ink-muted">
                            原因：{entry.reason}
                          </p>
                        )}
                      </div>

                      <Button
                        type="button"
                        variant={entry.isActive ? "outline" : "seal"}
                        size="sm"
                        disabled={togglingBlockedId === entry.id}
                        onClick={() => void handleToggleBlockedPhone(entry)}
                      >
                        {togglingBlockedId === entry.id
                          ? "更新中..."
                          : entry.isActive
                            ? "解除封鎖"
                            : "重新封鎖"}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </section>
      </div>
    </div>
  );
}

export default AdminDashboard;