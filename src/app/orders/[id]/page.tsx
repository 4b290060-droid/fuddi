"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { formatPrice } from "@/lib/pricing";

interface OrderProgressItem {
  id: number;
  name: string;
  price: number;
  quantity: number;
  subtotal: number;
}

interface OrderProgressDTO {
  id: number;
  type: "PICKUP" | "DELIVERY" | string;
  status: string;
  customerName: string;
  deliveryAddress: string | null;
  pickupTime: string | null;
  note: string | null;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  createdAt: string;
  updatedAt: string;
  items: OrderProgressItem[];
}

const STATUS_LABEL: Record<string, string> = {
  PENDING: "待處理",
  PREPARING: "製作中",
  READY: "可取餐",
  OUT_FOR_DELIVERY: "外送中",
  COMPLETED: "已完成",
  CANCELLED: "已取消",
};

const STEPS_BY_TYPE: Record<string, string[]> = {
  PICKUP: ["PENDING", "PREPARING", "READY", "COMPLETED"],
  DELIVERY: ["PENDING", "PREPARING", "OUT_FOR_DELIVERY", "COMPLETED"],
};

function formatTime(raw: string) {
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString("zh-TW", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function OrderProgressContent() {
  const params = useParams<{ id: string }>();
  const orderId = params?.id ?? "";

  const [order, setOrder] = useState<OrderProgressDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string>("");

  const fetchProgress = useCallback(async () => {
    if (!orderId) return;
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as {
        order?: OrderProgressDTO;
        error?: string;
      };
      if (!res.ok || !data.order) {
        setError(data.error || "找不到訂單進度。");
        return;
      }
      setOrder(data.order);
      setError(null);
      setLastUpdated(
        new Date().toLocaleTimeString("zh-TW", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        }),
      );
    } catch {
      setError("網路異常，無法更新訂單進度。");
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
      let active = true;
      const run = () => {
        if (!active) return;
        void fetchProgress();
      };
      const initialTimer = setTimeout(run, 0);
      const timer = setInterval(run, 12_000);
      return () => {
        active = false;
        clearTimeout(initialTimer);
        clearInterval(timer);
      };
    }, [fetchProgress]);

  const steps = useMemo(() => {
    if (!order) return STEPS_BY_TYPE.PICKUP;
    return STEPS_BY_TYPE[order.type] ?? STEPS_BY_TYPE.PICKUP;
  }, [order]);

  const currentStepIndex = useMemo(() => {
    if (!order) return 0;
    if (order.status === "CANCELLED") return -1;
    const idx = steps.indexOf(order.status);
    return idx >= 0 ? idx : 0;
  }, [order, steps]);

  const isPendingOutsideConfirm = Boolean(
    order?.note?.includes("[北港鎮外-待老闆確認外送與運費]"),
  );

  return (
    <div className="min-h-screen bg-paper px-4 py-8 text-ink sm:px-6">
      <div className="mx-auto max-w-2xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <div className="flex items-center gap-3">
            <img
              src="/logo.png"
              alt="富地食堂"
              className="h-11 w-11 rounded-full border border-line bg-paper-deep object-cover"
            />
            <div>
              <p className="text-xs tracking-[0.2em] text-ink-muted">ORDER TRACKING</p>
              <h1 className="font-serif-title text-2xl font-bold tracking-[0.06em]">
                訂單進度查詢{orderId ? ` #${orderId}` : ""}
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void fetchProgress()}
            >
              重新整理
            </Button>
            <Link href="/">
              <Button type="button" variant="seal" size="sm">
                返回菜單
              </Button>
            </Link>
          </div>
        </header>

        {loading && !order ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-ink-muted">
              正在查詢訂單進度...
            </CardContent>
          </Card>
        ) : error && !order ? (
          <Card>
            <CardContent className="space-y-3 py-10 text-center">
              <p className="text-sm text-seal">{error}</p>
              <Link href="/">
                <Button type="button" variant="outline" size="sm">
                  回到首頁
                </Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          order && (
            <>
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs text-ink-muted">
                        {order.type === "DELIVERY" ? "外送訂單" : "自取訂單"} ·{" "}
                        {order.customerName}
                      </p>
                      <h2 className="font-serif-title mt-1 text-xl font-bold text-seal">
                        目前狀態：{STATUS_LABEL[order.status] ?? order.status}
                      </h2>
                    </div>
                    <div className="text-right text-xs text-ink-muted">
                      <p>下單：{formatTime(order.createdAt)}</p>
                      {lastUpdated && <p>已同步：{lastUpdated}</p>}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {order.status === "CANCELLED" ? (
                    <div className="rounded-sm border border-seal/40 bg-[#fff6f5] px-4 py-3 text-sm text-seal">
                      此訂單已取消。若有疑問請直接聯繫店家。
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {steps.map((step, idx) => {
                        const reached = idx <= currentStepIndex;
                        const active = idx === currentStepIndex;
                        return (
                          <div
                            key={step}
                            className={`rounded-sm border px-3 py-2.5 text-center text-xs ${
                              active
                                ? "border-seal bg-seal font-semibold text-white"
                                : reached
                                  ? "border-line bg-paper-deep font-medium text-ink"
                                  : "border-line/60 bg-paper text-ink-muted"
                            }`}
                          >
                            <p className="text-[10px] opacity-80">步驟 {idx + 1}</p>
                            <p className="mt-0.5">{STATUS_LABEL[step] ?? step}</p>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {isPendingOutsideConfirm && (
                    <div className="rounded-sm border border-amber-400/70 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
                      此訂單位於雲林縣北港鎮外，目前正由老闆確認是否外送及運費。
                    </div>
                  )}

                  <div className="space-y-1 rounded-sm border border-line bg-paper-deep/60 p-3 text-xs">
                    {order.type === "DELIVERY" ? (
                      <p>
                        <span className="text-ink-muted">外送地址：</span>
                        <span className="font-medium">
                          {order.deliveryAddress || "未填寫"}
                        </span>
                      </p>
                    ) : (
                      <p>
                        <span className="text-ink-muted">希望取餐時間：</span>
                        <span className="font-medium">
                          {order.pickupTime || "未填寫"}
                        </span>
                      </p>
                    )}
                    {order.note && (
                      <p className="text-seal">
                        <span className="text-ink-muted">備註：</span>
                        {order.note}
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <h3 className="font-serif-title text-base font-bold">餐點與金額明細</h3>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <ul className="divide-y divide-dashed divide-line/80">
                    {order.items.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between py-2"
                      >
                        <span>
                          {item.name} × {item.quantity}
                        </span>
                        <span>{formatPrice(item.subtotal)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="space-y-1 border-t border-line pt-3 text-xs">
                    <div className="flex justify-between text-ink-muted">
                      <span>餐點小計</span>
                      <span>{formatPrice(order.subtotal)}</span>
                    </div>
                    <div className="flex justify-between text-ink-muted">
                      <span>外送運費</span>
                      <span>{formatPrice(order.deliveryFee)}</span>
                    </div>
                    <div className="flex justify-between pt-1 text-sm font-bold text-seal">
                      <span>總計</span>
                      <span>{formatPrice(order.totalAmount)}</span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <p className="text-center text-xs text-ink-muted">
                頁面每 12 秒自動更新一次狀態，也可隨時按「重新整理」。
              </p>
            </>
          )
        )}
      </div>
    </div>
  );
}

export default function OrderProgressPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-paper px-4 py-10 text-center text-sm text-ink-muted">
          正在載入訂單進度...
        </div>
      }
    >
      <OrderProgressContent />
    </Suspense>
  );
}