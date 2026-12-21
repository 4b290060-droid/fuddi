"use client";


const CHINESE_NAME_RE = /^[\u4e00-\u9fff\u3400-\u4dbf?]{2,20}$/;
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  getCartCount,
  getCartSubtotal,
  useCartStore,
} from "@/store/cart-store";
import { getBusinessHoursStatus } from "@/lib/business-hours";
import { formatPrice } from "@/lib/pricing";
import {
  getAvailableTimeSlots,
  getUpcomingDateOptions,
} from "@/lib/pickup-slots";
import { initLiff } from "@/lib/liff";

const DELIVERY_MIN_SUBTOTAL = 300;
const DELIVERY_FEE = 0;

type MenuItemDTO = {
  id: number;
  name: string;
  price: number;
  isAvailable: boolean;
  categoryId?: number;
  description?: string | null;
  imageUrl?: string | null;
};

type CategoryDTO = {
  id: number;
  name: string;
  items: MenuItemDTO[];
};

type StoreConfigDTO = {
  name: string;
  address: string;
  phone: string;
  businessHours: string;
  deliveryFee: number;
};

type MenuPageProps = {
  store: StoreConfigDTO;
  categories: CategoryDTO[];
};

type CreatedOrderResponse = {
  order: {
    id: number;
    type: "PICKUP" | "DELIVERY";
    status: string;
    subtotal: number;
    deliveryFee: number;
    totalAmount: number;
  };
  summary: string;
  notification?: {
    linePush?: {
      attempted: boolean;
      delivered: boolean;
      reason?: string;
    };
  };
};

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

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [note, setNote] = useState("");
  const [lineUserId, setLineUserId] = useState<string | null>(null);
  const [liffStatus, setLiffStatus] = useState<"idle" | "ready" | "fallback">("idle");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<CreatedOrderResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState<Date | null>(null);

  const referenceNow = now ?? new Date();
  const dateOptions = useMemo(
    () => getUpcomingDateOptions(7, referenceNow),
    [referenceNow],
  );
  const [pickupDate, setPickupDate] = useState<string>(
    () => getUpcomingDateOptions(7)[0]?.value ?? "",
  );
  const availableSlots = useMemo(
    () => getAvailableTimeSlots(pickupDate, referenceNow),
    [pickupDate, referenceNow],
  );
  const [selectedSlot, setSelectedSlot] = useState<string>("");
  const effectiveSlot =
    selectedSlot && availableSlots.includes(selectedSlot)
      ? selectedSlot
      : (availableSlots[0] ?? "");

  useEffect(() => {
    let cancelled = false;
    let intervalId: ReturnType<typeof setInterval> | undefined;

    const params = new URLSearchParams(window.location.search);
    const idFromQuery = params.get("lineUserId")?.trim() || null;

    const msToNextMinute = 60_000 - (Date.now() % 60_000);
    const timeoutId = setTimeout(() => {
      if (cancelled) return;
      setNow(new Date());
      intervalId = setInterval(() => {
        if (!cancelled) setNow(new Date());
      }, 60_000);
    }, msToNextMinute);

    (async () => {
      try {
        const result = await initLiff({ loginIfInClient: true });
        if (cancelled) return;

        if (result.lineUserId) {
          setLineUserId(result.lineUserId);
          setLiffStatus("ready");
          return;
        }

        if (idFromQuery) {
          setLineUserId(idFromQuery);
        }
        setLiffStatus(result.enabled ? "ready" : "fallback");
      } catch (err) {
        if (cancelled) return;
        if (idFromQuery) {
          setLineUserId(idFromQuery);
        }
        setLiffStatus("fallback");
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
      if (intervalId) clearInterval(intervalId);
    };
  }, []);

  const subtotal = getCartSubtotal(items);
  const cartCount = getCartCount(items);
  const deliveryFee = DELIVERY_FEE;
  const total = subtotal;
  const isDeliveryBelowMin =
    orderType === "DELIVERY" && subtotal < DELIVERY_MIN_SUBTOTAL;
  const remainingForDelivery = Math.max(0, DELIVERY_MIN_SUBTOTAL - subtotal);

  const businessStatus = useMemo(
    () => getBusinessHoursStatus(referenceNow),
    [referenceNow],
  );
  const hoursSummary = store.businessHours;

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories
      .filter((c) => activeCategoryId === "ALL" || c.id === activeCategoryId)
      .map((c) => ({
        ...c,
        items: c.items.filter((item) => !q || item.name.toLowerCase().includes(q)),
      }))
      .filter((c) => c.items.length > 0);
  }, [categories, activeCategoryId, search]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCopied(false);

    if (items.length === 0) {
      setError("請先選擇至少一項餐點。");
      return;
    }

    if (!CHINESE_NAME_RE.test(customerName.trim())) {
      setError("請輸入 2～20 個字的中文聯絡人姓名。");
      return;
    }

    if (orderType === "DELIVERY" && subtotal < DELIVERY_MIN_SUBTOTAL) {
      setError(
        `北港鎮外送需滿 NT$${DELIVERY_MIN_SUBTOTAL}（目前小計 NT$${subtotal}，還差 NT$${remainingForDelivery}）。`,
      );
      return;
    }

    if (!pickupDate || !effectiveSlot) {
      setError("請選擇有效的預約日期與 15 分鐘時段（需從現在起算至少 15 分鐘）。");
      return;
    }

    const scheduledTime = `${pickupDate} ${effectiveSlot}`;

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: orderType,
          customerName,
          customerPhone,
          deliveryAddress: orderType === "DELIVERY" ? deliveryAddress : undefined,
          pickupTime: scheduledTime,
          note: note || undefined,
          lineUserId: lineUserId || undefined,
          items: items.map((i) => ({
            menuItemId: i.menuItemId,
            quantity: i.quantity,
          })),
        }),
      });

      const data = (await res.json()) as CreatedOrderResponse & { error?: string };
      if (!res.ok) {
        setError(data.error || "建立訂單失敗，請稍後再試。");
        return;
      }

      setCreatedOrder(data);
      setIsCartOpen(false);
      clear();
    } catch {
      setError("網路連線異常，請稍後再試。");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCopySummary() {
    if (!createdOrder?.summary) return;
    try {
      await navigator.clipboard.writeText(createdOrder.summary);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    {error && (
                  <p className="mt-3 rounded-sm border border-seal/30 bg-[#fff6f5] px-3 py-2 text-sm text-seal">
                    {error}
                  </p>
                )}

                <Button
                  type="submit"
                  variant="seal"
                  className="mt-4 w-full"
                  disabled={
                    isSubmitting ||
                    items.length === 0 ||
                    isDeliveryBelowMin ||
                    !effectiveSlot
                  }
                >
                  {isSubmitting ? "送出中..." : `送出訂單（${formatPrice(total)}）`}
                </Button>
                <p className="mt-3 text-[11px] leading-5 text-ink-muted">
                  送出後由系統於 server 端重新計算金額並建立訂單。
                  {lineUserId ? "已自動帶入 LINE 帳號，送出後將同步通知。" : "未偵測到 LINE 帳號，仍可以一般網頁模式送出訂單。"}
                </p>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
