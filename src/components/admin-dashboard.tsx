"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type BlockedPhoneEntry = {
  id: number;
  phone: string;
  reason: string | null;
  noShowCount: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

type AdminOrderItem = {
  id: number;
  name: string;
  price: number;
  quantity: number;
  subtotal: number;
};

type AdminOrder = {
  id: number;
  type: "PICKUP" | "DELIVERY";
  status: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string | null;
  pickupTime: string | null;
  note: string | null;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  createdAt: string;
  items: AdminOrderItem[];
};

type RevenueSummary = {
  revenueToday: number;
  revenue7d: number;
  revenue30d: number;
  orderCountToday: number;
  orderCount7d: number;
  orderCount30d: number;
  cancelledCount30d: number;
  pickupRevenue30d: number;
  deliveryRevenue30d: number;
  avgOrderValue30d: number;
};

const ORDER_STATUS_LABELS: Record<string, string> = {
  PENDING: "待確認",
  CONFIRMED: "已接單",
  PREPARING: "製作中",
  READY: "可取餐／配送中",
  COMPLETED: "已完成",
  CANCELLED: "已取消",
};

export function AdminDashboard() {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<number | null>(null);

  const [revenue, setRevenue] = useState<RevenueSummary | null>(null);
  const [revenueLoading, setRevenueLoading] = useState(false);
  const [cleanupCandidateCount, setCleanupCandidateCount] = useState<number | null>(null);
  const [cleanupLoading, setCleanupLoading] = useState(false);
  const [cleanupMessage, setCleanupMessage] = useState<string | null>(null);

  const [blockedPhones, setBlockedPhones] = useState<BlockedPhoneEntry[]>([]);
  const [blockedLoading, setBlockedLoading] = useState(false);
  const [blockedError, setBlockedError] = useState<string | null>(null);
  const [blockPhoneInput, setBlockPhoneInput] = useState("");
  const [blockReasonInput, setBlockReasonInput] = useState("");
  const [blockSubmitting, setBlockSubmitting] = useState(false);
  const [togglingBlockedId, setTogglingBlockedId] = useState<number | null>(null);

  const handleUnauthorized = useCallback(() => {
    window.location.href = "/admin/login";
  }, []);

  const fetchOrders = useCallback(async () => {
    setOrdersLoading(true);
    setOrdersError(null);
    try {
      const res = await fetch("/api/admin/orders", { cache: "no-store" });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json()) as { orders?: AdminOrder[]; error?: string };
      if (!res.ok) {
        setOrdersError(data.error || "無法載入訂單資料。");
        return;
      }
      setOrders(data.orders ?? []);
    } catch {
      setOrdersError("網路異常，無法載入訂單資料。");
    } finally {
      setOrdersLoading(false);
    }
  }, [handleUnauthorized]);

  const fetchRevenue = useCallback(async () => {
    setRevenueLoading(true);
    try {
      const [revRes, cleanupRes] = await Promise.all([
        fetch("/api/admin/revenue", { cache: "no-store" }),
        fetch("/api/admin/orders/cleanup", { cache: "no-store" }),
      ]);
      if (revRes.status === 401 || cleanupRes.status === 401) {
        handleUnauthorized();
        return;
      }
      if (revRes.ok) {
        const data = (await revRes.json()) as RevenueSummary;
        setRevenue(data);
      }
      if (cleanupRes.ok) {
        const data = (await cleanupRes.json()) as { candidateCount?: number };
        setCleanupCandidateCount(data.candidateCount ?? 0);
      }
    } finally {
      setRevenueLoading(false);
    }
  }, [handleUnauthorized]);

  const fetchBlockedPhones = useCallback(async () => {
    setBlockedLoading(true);
    setBlockedError(null);
    try {
      const res = await fetch("/api/admin/blocked-phones", { cache: "no-store" });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json()) as { phones?: BlockedPhoneEntry[]; error?: string };
      if (!res.ok) {
        setBlockedError(data.error || "無法載入黑名單。");
        return;
      }
      setBlockedPhones(data.phones ?? []);
    } catch {
      setBlockedError("網路異常，無法載入黑名單。");
    } finally {
      setBlockedLoading(false);
    }
  }, [handleUnauthorized]);

  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      await Promise.resolve();
      if (cancelled) return;

      setOrdersLoading(true);
      setOrdersError(null);
      setRevenueLoading(true);
      setBlockedLoading(true);
      setBlockedError(null);

      try {
        const [ordersRes, revRes, cleanupRes, blockedRes] = await Promise.all([
          fetch("/api/admin/orders", { cache: "no-store" }),
          fetch("/api/admin/revenue", { cache: "no-store" }),
          fetch("/api/admin/orders/cleanup", { cache: "no-store" }),
          fetch("/api/admin/blocked-phones", { cache: "no-store" }),
        ]);

        if (cancelled) return;

        if (
          ordersRes.status === 401 ||
          revRes.status === 401 ||
          cleanupRes.status === 401 ||
          blockedRes.status === 401
        ) {
          handleUnauthorized();
          return;
        }

        const ordersData = (await ordersRes.json()) as {
          orders?: AdminOrder[];
          error?: string;
        };
        if (ordersRes.ok) {
          setOrders(ordersData.orders ?? []);
        } else {
          setOrdersError(ordersData.error || "無法載入訂單資料。");
        }

        if (revRes.ok) {
          const revData = (await revRes.json()) as RevenueSummary;
          setRevenue(revData);
        }

        if (cleanupRes.ok) {
          const cleanupData = (await cleanupRes.json()) as {
            candidateCount?: number;
          };
          setCleanupCandidateCount(cleanupData.candidateCount ?? 0);
        }

        const blockedData = (await blockedRes.json()) as {
          phones?: BlockedPhoneEntry[];
          error?: string;
        };
        if (blockedRes.ok) {
          setBlockedPhones(blockedData.phones ?? []);
        } else {
          setBlockedError(blockedData.error || "無法載入黑名單。");
        }
      } catch {
        if (!cancelled) {
          setOrdersError("網路異常，無法載入訂單資料。");
          setBlockedError("網路異常，無法載入黑名單。");
        }
      } finally {
        if (!cancelled) {
          setOrdersLoading(false);
          setRevenueLoading(false);
          setBlockedLoading(false);
        }
      }
    }

    void loadInitial();

    return () => {
      cancelled = true;
    };
  }, [handleUnauthorized]);

  async function handleCleanupOldOrders() {
    const confirmed = window.confirm(
      `確定要清理 30 天前已結案或已取消的訂單嗎？目前符合條件約 ${cleanupCandidateCount ?? 0} 筆。`,
    );
    if (!confirmed) return;

    setCleanupLoading(true);
    setCleanupMessage(null);
    try {
      const res = await fetch("/api/admin/orders/cleanup", { method: "POST" });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json()) as {
        deletedOrders?: number;
        deletedItems?: number;
        error?: string;
      };
      if (!res.ok) {
        setCleanupMessage(data.error ?? "清理失敗。");
        return;
      }
      setCleanupMessage(
        `已清理 ${data.deletedOrders ?? 0} 筆舊訂單（明細 ${data.deletedItems ?? 0} 筆）。`,
      );
      await Promise.all([fetchOrders(), fetchRevenue()]);
    } catch {
      setCleanupMessage("網路異常，清理失敗。");
    } finally {
      setCleanupLoading(false);
    }
  }

  async function handleUpdateOrderStatus(orderId: number, status: string) {
    setOrdersError(null);
    setUpdatingOrderId(orderId);
    try {
      const res = await fetch("/api/admin/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: orderId, status }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setOrdersError(data.error || "更新訂單狀態失敗。");
        return;
      }
      await Promise.all([fetchOrders(), fetchRevenue()]);
    } catch {
      setOrdersError("網路異常，更新訂單狀態失敗。");
    } finally {
      setUpdatingOrderId(null);
    }
  }

  async function handleMarkNoShow(phone: string, orderId: number) {
    setBlockedError(null);
    try {
      const res = await fetch("/api/admin/blocked-phones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone,
          reason: `訂單 #${orderId} 棄單／未取餐`,
          incrementNoShow: true,
          activateThreshold: 2,
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setBlockedError(data.error || "記錄棄單失敗。");
        return;
      }
      await fetchBlockedPhones();
    } catch {
      setBlockedError("網路異常，記錄棄單失敗。");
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
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setBlockedError(data.error || "加入黑名單失敗。");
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
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setBlockedError(data.error || "更新封鎖狀態失敗。");
        return;
      }
      await fetchBlockedPhones();
    } catch {
      setBlockedError("網路異常，更新封鎖狀態失敗。");
    } finally {
      setTogglingBlockedId(null);
    }
  }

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
                void fetchOrders();
                void fetchRevenue();
                void fetchBlockedPhones();
              }}
            >
              全部重新整理
            </Button>
          </div>
        </header>

        {/* 營業額總覽與 30 天訂單清理 */}
        <section>
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs tracking-[0.2em] text-ink-muted">
                    REVENUE &amp; RETENTION
                  </p>
                  <h2 className="font-serif-title mt-1 text-xl font-bold tracking-[0.06em]">
                    營業額總覽與 30 天訂單清理
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={revenueLoading}
                    onClick={() => void fetchRevenue()}
                  >
                    {revenueLoading ? "更新中..." : "重新整理"}
                  </Button>
                  <Button
                    type="button"
                    variant="seal"
                    size="sm"
                    disabled={cleanupLoading}
                    onClick={() => void handleCleanupOldOrders()}
                  >
                    {cleanupLoading
                      ? "清理中..."
                      : `清理 30 天前舊單${cleanupCandidateCount !== null ? ` (${cleanupCandidateCount})` : ""}`}
                  </Button>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {cleanupMessage && (
                <p className="rounded-sm border border-line bg-paper-deep px-3 py-2 text-sm text-ink">
                  {cleanupMessage}
                </p>
              )}

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-sm border border-line bg-paper-deep/60 p-4">
                  <p className="text-xs text-ink-muted">今日有效營業額</p>
                  <p className="mt-1 text-xl font-bold tabular-nums text-seal">
                    NT${revenue?.revenueToday ?? 0}
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">
                    {revenue?.orderCountToday ?? 0} 筆訂單
                  </p>
                </div>
                <div className="rounded-sm border border-line bg-paper-deep/60 p-4">
                  <p className="text-xs text-ink-muted">近 7 天有效營業額</p>
                  <p className="mt-1 text-xl font-bold tabular-nums text-ink">
                    NT${revenue?.revenue7d ?? 0}
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">
                    {revenue?.orderCount7d ?? 0} 筆訂單
                  </p>
                </div>
                <div className="rounded-sm border border-line bg-paper-deep/60 p-4">
                  <p className="text-xs text-ink-muted">近 30 天有效營業額</p>
                  <p className="mt-1 text-xl font-bold tabular-nums text-ink">
                    NT${revenue?.revenue30d ?? 0}
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">
                    均單 NT${revenue?.avgOrderValue30d ?? 0}（取消 {revenue?.cancelledCount30d ?? 0} 單）
                  </p>
                </div>
                <div className="rounded-sm border border-line bg-paper-deep/60 p-4">
                  <p className="text-xs text-ink-muted">近 30 天自取 / 外送</p>
                  <p className="mt-1 text-sm font-semibold tabular-nums text-ink">
                    自取 NT${revenue?.pickupRevenue30d ?? 0}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                    外送 NT${revenue?.deliveryRevenue30d ?? 0}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* 訂單管理區塊 */}
        <section>
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs tracking-[0.2em] text-ink-muted">ORDERS</p>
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
                <p className="py-6 text-center text-sm text-ink-muted">載入訂單中...</p>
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
                          <span className="font-bold tabular-nums">#{order.id}</span>
                          <span className="rounded-sm bg-ink px-2 py-0.5 text-xs text-paper">
                            {order.type === "DELIVERY" ? "外送" : "自取"}
                          </span>
                          <span className="rounded-sm border border-line bg-paper px-2 py-0.5 text-xs">
                            {ORDER_STATUS_LABELS[order.status] ?? order.status}
                          </span>
                          <span className="font-medium">{order.customerName}</span>
                          <span className="tabular-nums text-ink-muted">
                            {order.customerPhone}
                          </span>
                        </div>
                        <span className="font-semibold tabular-nums text-seal">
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
                            void handleUpdateOrderStatus(order.id, "CONFIRMED")
                          }
                        >
                          接單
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
                          onClick={() =>
                            void handleMarkNoShow(order.customerPhone, order.id)
                          }
                        >
                          記棄單一次
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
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