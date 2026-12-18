"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatPrice } from "@/lib/pricing";

export type AdminOrderItem = {
  id: number;
  name: string;
  price: number;
  quantity: number;
  subtotal: number;
  orderId?: number;
  menuItemId?: number;
};

export type AdminOrder = {
  id: number;
  type: "PICKUP" | "DELIVERY";
  status: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress?: string | null;
  pickupTime?: string | null;
  note?: string | null;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  lineUserId?: string | null;
  createdAt: string | Date;
  updatedAt?: string | Date;
  items: AdminOrderItem[];
};

export type BlockedPhone = {
  id: number;
  phone: string;
  reason: string | null;
  noShowCount: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AdminDashboardProps = {
  initialOrders?: AdminOrder[];
  initialCategories?: unknown[];
  usingDefaultPasscode?: boolean;
};

const ORDER_STATUS_LABELS: Record<string, string> = {
  PENDING: "待接單",
  PREPARING: "製作中",
  READY: "待自取",
  OUT_FOR_DELIVERY: "外送中",
  COMPLETED: "已完成",
  CANCELLED: "已取消",
};

const NEXT_STATUS_OPTIONS: Record<string, Record<string, string[]>> = {
  PICKUP: {
    PENDING: ["PREPARING", "CANCELLED"],
    PREPARING: ["READY", "CANCELLED"],
    READY: ["COMPLETED", "CANCELLED"],
    COMPLETED: [],
    CANCELLED: [],
  },
  DELIVERY: {
    PENDING: ["PREPARING", "CANCELLED"],
    PREPARING: ["OUT_FOR_DELIVERY", "CANCELLED"],
    OUT_FOR_DELIVERY: ["COMPLETED", "CANCELLED"],
    COMPLETED: [],
    CANCELLED: [],
  },
};

export function AdminDashboard({
  initialOrders = [],
  usingDefaultPasscode = false,
}: AdminDashboardProps = {}) {
  const router = useRouter();

  const [orders, setOrders] = useState<AdminOrder[]>(initialOrders);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<number | null>(null);

  const [blockedPhones, setBlockedPhones] = useState<BlockedPhone[]>([]);
  const [blockedLoading, setBlockedLoading] = useState(true);
  const [blockedError, setBlockedError] = useState<string | null>(null);
  const [newBlockPhone, setNewBlockPhone] = useState("");
  const [newBlockReason, setNewBlockReason] = useState("");
  const [isSubmittingBlock, setIsSubmittingBlock] = useState(false);

  const fetchBlockedPhones = useCallback(async () => {
    const res = await fetch("/api/admin/blocked-phones", {
      cache: "no-store",
    });
    if (res.status === 401) {
      router.push("/admin/login");
      return null;
    }
    const data = (await res.json()) as {
      blockedPhones?: BlockedPhone[];
      phones?: BlockedPhone[];
      items?: BlockedPhone[];
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || "無法載入黑名單資料。");
    }
    return data.blockedPhones ?? data.phones ?? data.items ?? [];
  }, [router]);

  const loadBlockedPhones = useCallback(async () => {
    setBlockedLoading(true);
    setBlockedError(null);
    try {
      const list = await fetchBlockedPhones();
      if (list) setBlockedPhones(list);
    } catch (err) {
      setBlockedError(
        err instanceof Error ? err.message : "網路異常，無法載入黑名單。",
      );
    } finally {
      setBlockedLoading(false);
    }
  }, [fetchBlockedPhones]);

  useEffect(() => {
    let active = true;

    fetchBlockedPhones()
      .then((list) => {
        if (!active || !list) return;
        setBlockedPhones(list);
        setBlockedError(null);
      })
      .catch((err) => {
        if (!active) return;
        setBlockedError(
          err instanceof Error ? err.message : "網路異常，無法載入黑名單。",
        );
      })
      .finally(() => {
        if (active) setBlockedLoading(false);
      });

    return () => {
      active = false;
    };
  }, [fetchBlockedPhones]);

  async function handleLogout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.push("/admin/login");
  }

  async function handleUpdateStatus(orderId: number, nextStatus: string) {
    setOrdersError(null);
    setUpdatingOrderId(orderId);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json()) as {
        order?: AdminOrder;
        error?: string;
      };
      if (!res.ok) {
        setOrdersError(data.error || "更新訂單狀態失敗。");
        return;
      }
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? { ...o, status: data.order?.status ?? nextStatus }
            : o,
        ),
      );
    } catch {
      setOrdersError("網路異常，更新訂單狀態失敗。");
    } finally {
      setUpdatingOrderId(null);
    }
  }

  async function handleManualBlock(e: React.FormEvent) {
    e.preventDefault();
    setBlockedError(null);

    const normalized = newBlockPhone.replace(/[-\s]/g, "");
    if (!/^09\d{8}$/.test(normalized)) {
      setBlockedError("請輸入有效的台灣手機號碼（09 開頭共 10 碼）。");
      return;
    }

    setIsSubmittingBlock(true);
    try {
      const res = await fetch("/api/admin/blocked-phones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: normalized,
          reason: newBlockReason.trim() || "後台手動封鎖",
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setBlockedError(data.error || "手動封鎖失敗。");
        return;
      }
      setNewBlockPhone("");
      setNewBlockReason("");
      await loadBlockedPhones();
    } catch {
      setBlockedError("網路異常，手動封鎖失敗。");
    } finally {
      setIsSubmittingBlock(false);
    }
  }

  async function handleToggleBlocked(item: BlockedPhone, nextActive: boolean) {
    setBlockedError(null);
    try {
      const res = await fetch("/api/admin/blocked-phones", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, isActive: nextActive }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setBlockedError(data.error || "更新封鎖狀態失敗。");
        return;
      }
      await loadBlockedPhones();
    } catch {
      setBlockedError("網路異常，更新封鎖狀態失敗。");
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
        router.push("/admin/login");
        return;
      }
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setBlockedError(data.error || "記錄棄單失敗。");
        return;
      }
      await loadBlockedPhones();
    } catch {
      setBlockedError("網路異常，記錄棄單失敗。");
    }
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="border-b border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Image
              src="/logo.png"
              alt="富地食堂"
              width={40}
              height={40}
              className="h-10 w-10 shrink-0 rounded-full border border-line bg-paper-deep object-cover"
            />
            <div>
              <p className="text-xs tracking-[0.2em] text-ink-muted">
                ADMIN CONSOLE
              </p>
              <div className="flex items-center gap-2">
                <h1 className="font-serif-title text-xl font-bold tracking-[0.06em]">
                  富地食堂後台
                </h1>
                {usingDefaultPasscode && (
                  <span className="rounded-sm bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                    使用預設密碼
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="rounded-sm border border-line px-3 py-1.5 text-xs text-ink-muted hover:bg-paper-deep hover:text-ink"
            >
              回到前台菜單
            </Link>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleLogout}
            >
              登出
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-4 py-6 sm:px-6">
        <section>
          <div className="mb-3 flex items-baseline justify-between border-b border-line pb-2">
            <h2 className="font-serif-title text-xl font-bold tracking-[0.06em]">
              訂單管理
            </h2>
            <span className="text-xs text-ink-muted">
              共 {orders.length} 筆訂單
            </span>
          </div>

          {ordersError && (
            <p className="mb-3 rounded-sm border border-seal/30 bg-[#fff6f5] px-3 py-2 text-xs text-seal">
              {ordersError}
            </p>
          )}

          {orders.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-ink-muted">
                目前尚無訂單。
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {orders.map((order) => {
                const nextStatuses =
                  NEXT_STATUS_OPTIONS[order.type]?.[order.status] ?? [];
                return (
                  <Card key={order.id}>
                    <CardHeader className="pb-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-ink">
                            #{order.id}
                          </span>
                          <span className="rounded-sm bg-paper-deep px-2 py-0.5 text-xs text-ink">
                            {order.type === "PICKUP" ? "自取" : "外送"}
                          </span>
                          <span className="rounded-sm bg-seal/10 px-2 py-0.5 text-xs font-medium text-seal">
                            {ORDER_STATUS_LABELS[order.status] ?? order.status}
                          </span>
                        </div>
                        <span className="text-sm font-semibold text-seal">
                          {formatPrice(order.totalAmount)}
                        </span>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3 text-sm">
                      <div className="grid gap-1 text-xs text-ink-muted sm:grid-cols-2">
                        <p>
                          顧客：
                          <span className="text-ink">{order.customerName}</span>
                          （{order.customerPhone}）
                        </p>
                        <p>
                          {order.type === "DELIVERY"
                            ? `地址：${order.deliveryAddress || "未填寫"}`
                            : `取餐時間：${order.pickupTime || "未填寫"}`}
                        </p>
                        {order.note && (
                          <p className="text-amber-900 sm:col-span-2">
                            備註：{order.note}
                          </p>
                        )}
                      </div>

                      <div className="rounded-sm border border-dashed border-line bg-paper-deep/40 p-2.5 text-xs">
                        {order.items.map((item) => (
                          <div
                            key={item.id}
                            className="flex justify-between py-0.5"
                          >
                            <span>
                              {item.name} × {item.quantity}
                            </span>
                            <span>{formatPrice(item.subtotal)}</span>
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {nextStatuses.map((status) => (
                            <Button
                              key={status}
                              type="button"
                              size="sm"
                              variant={
                                status === "CANCELLED" ? "outline" : "seal"
                              }
                              disabled={updatingOrderId === order.id}
                              onClick={() => handleUpdateStatus(order.id, status)}
                            >
                              改為{ORDER_STATUS_LABELS[status] ?? status}
                            </Button>
                          ))}
                        </div>

                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            handleMarkNoShow(order.customerPhone, order.id)
                          }
                        >
                          記一次棄單
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </section>

        <section>
          <div className="mb-3 flex items-baseline justify-between border-b border-line pb-2">
            <h2 className="font-serif-title text-xl font-bold tracking-[0.06em]">
              棄單電話黑名單
            </h2>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void loadBlockedPhones()}
              disabled={blockedLoading}
            >
              {blockedLoading ? "載入中..." : "重新整理"}
            </Button>
          </div>

          <Card className="mb-4">
            <CardContent className="pt-4">
              <form
                onSubmit={handleManualBlock}
                className="flex flex-wrap items-end gap-3"
              >
                <div className="w-full sm:w-48">
                  <Input
                    label="手機號碼 *"
                    value={newBlockPhone}
                    onChange={(e) => setNewBlockPhone(e.target.value)}
                    placeholder="0912345678"
                    required
                  />
                </div>
                <div className="min-w-[200px] flex-1">
                  <Input
                    label="封鎖原因（選填）"
                    value={newBlockReason}
                    onChange={(e) => setNewBlockReason(e.target.value)}
                    placeholder="例如：多次未取餐"
                  />
                </div>
                <Button
                  type="submit"
                  variant="seal"
                  disabled={isSubmittingBlock}
                >
                  {isSubmittingBlock ? "處理中..." : "手動封鎖"}
                </Button>
              </form>
            </CardContent>
          </Card>

          {blockedError && (
            <p className="mb-3 rounded-sm border border-seal/30 bg-[#fff6f5] px-3 py-2 text-xs text-seal">
              {blockedError}
            </p>
          )}

          {blockedPhones.length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center text-sm text-ink-muted">
                目前黑名單尚無紀錄。
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-2">
              {blockedPhones.map((item) => (
                <Card key={item.id}>
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-ink">
                          {item.phone}
                        </span>
                        <span
                          className={`rounded-sm px-2 py-0.5 text-[11px] font-medium ${
                            item.isActive
                              ? "bg-seal text-white"
                              : "bg-paper-deep text-ink-muted"
                          }`}
                        >
                          {item.isActive ? "封鎖中" : "已解除"}
                        </span>
                        <span className="text-xs text-ink-muted">
                          棄單 {item.noShowCount} 次
                        </span>
                      </div>
                      {item.reason && (
                        <p className="text-xs text-ink-muted">
                          原因：{item.reason}
                        </p>
                      )}
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant={item.isActive ? "outline" : "seal"}
                      onClick={() => handleToggleBlocked(item, !item.isActive)}
                    >
                      {item.isActive ? "解除封鎖" : "重新封鎖"}
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}