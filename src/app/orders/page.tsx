"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

const STORAGE_KEY = "fuddi_last_order_id";
const HISTORY_KEY = "fuddi_order_history";
const LAST_ORDER_EVENT = "fuddi:last-order-id";

type PhoneOrderSummary = {
  id: string;
  type: string;
  status: string;
  customerNameMasked: string;
  pickupTime: string | null;
  total: number;
  createdAt: string;
};

function subscribeLastOrderId(cb: () => void) {
  if (typeof window === "undefined") return () => {};
  const handler = () => cb();
  window.addEventListener("storage", handler);
  window.addEventListener(LAST_ORDER_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(LAST_ORDER_EVENT, handler);
  };
}

function getLastOrderIdSnapshot(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function saveOrderToHistory(id: string) {
  if (typeof window === "undefined" || !id) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
    const raw = window.localStorage.getItem(HISTORY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    const next = [
      { id, at: Date.now() },
      ...(Array.isArray(list) ? list : []),
    ]
      .filter((x, i, arr) => x && x.id && arr.findIndex((y) => y.id === x.id) === i)
      .slice(0, 10);
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(LAST_ORDER_EVENT));
  } catch {
    // ignore storage errors
  }
}

export default function OrdersLookupPage() {
  const router = useRouter();
  const [orderId, setOrderId] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneOrders, setPhoneOrders] = useState<PhoneOrderSummary[]>([]);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [isSearchingPhone, setIsSearchingPhone] = useState(false);
  const [hasSearchedPhone, setHasSearchedPhone] = useState(false);

  const lastOrderId = useSyncExternalStore(
    subscribeLastOrderId,
    getLastOrderIdSnapshot,
    () => null
  );

  function handleIdSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = orderId.trim();
    if (!trimmed) return;
    saveOrderToHistory(trimmed);
    router.push(`/orders/${encodeURIComponent(trimmed)}`);
  }

  async function handlePhoneSubmit(e: React.FormEvent) {
    e.preventDefault();
    const digits = phone.replace(/\D/g, "");
    setPhoneError(null);
    setHasSearchedPhone(true);
    if (!/^09\d{8}$/.test(digits)) {
      setPhoneError("請輸入 10 碼台灣手機號碼（09 開頭）。");
      setPhoneOrders([]);
      return;
    }
    setIsSearchingPhone(true);
    try {
      const res = await fetch(`/api/orders?phone=${encodeURIComponent(digits)}`);
      const data = (await res.json()) as { orders?: PhoneOrderSummary[]; error?: string };
      if (!res.ok) {
        setPhoneError(data.error || "查詢失敗，請稍後再試。");
        setPhoneOrders([]);
        return;
      }
      setPhoneOrders(Array.isArray(data.orders) ? data.orders : []);
    } catch {
      setPhoneError("網路連線異常，請稍後再試。");
      setPhoneOrders([]);
    } finally {
      setIsSearchingPhone(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-10">
      <div className="space-y-6 rounded-sm border border-line bg-paper p-6">
        <div>
          <p className="text-xs tracking-[0.18em] text-seal">ORDER LOOKUP</p>
          <h1 className="mt-1 text-xl font-bold text-ink">查詢訂單進度</h1>
          <p className="mt-2 text-sm text-ink/70">
            忘記訂單編號或誤關確認卡時，可直接用訂購電話號碼找回訂單。
          </p>
        </div>

        {lastOrderId ? (
          <div className="rounded-sm border border-line/70 bg-[#fffaf8] p-3 text-sm">
            <div className="text-xs text-ink/60">最近一筆訂單</div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="font-mono font-semibold text-ink">#{lastOrderId}</span>
              <Link
                href={`/orders/${encodeURIComponent(lastOrderId)}`}
                className="rounded-sm bg-seal px-3 py-1.5 text-xs font-medium text-white"
              >
                追蹤訂單進度
              </Link>
            </div>
          </div>
        ) : null}

        <form onSubmit={handlePhoneSubmit} className="space-y-3 border-t border-line pt-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink">用訂購電話號碼查單</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="例如：0912345678"
              className="h-10 w-full rounded-sm border border-line bg-paper px-3 text-sm text-ink"
              required
            />
          </div>
          <button
            type="submit"
            disabled={isSearchingPhone}
            className="h-10 w-full rounded-sm bg-seal text-sm font-medium text-white disabled:opacity-60"
          >
            {isSearchingPhone ? "查詢中..." : "以電話查詢訂單"}
          </button>

          {phoneError ? <p className="text-xs text-seal">{phoneError}</p> : null}

          {hasSearchedPhone && !phoneError && !isSearchingPhone ? (
            phoneOrders.length > 0 ? (
              <div className="space-y-2 pt-1">
                {phoneOrders.map((order) => (
                  <Link
                    key={order.id}
                    href={`/orders/${encodeURIComponent(order.id)}`}
                    onClick={() => saveOrderToHistory(order.id)}
                    className="block rounded-sm border border-line/80 bg-[#fffaf8] p-3 text-sm hover:border-seal"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-ink">#{order.id}</span>
                      <span className="text-xs font-medium text-seal">{order.status}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-ink/70">
                      <span>
                        {order.customerNameMasked} · {order.type === "PICKUP" ? "自取" : "外送"}
                        {order.pickupTime ? `（${order.pickupTime}）` : ""}
                      </span>
                      <span className="font-medium text-ink">NT${order.total}</span>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-xs text-ink/65">查無此電話號碼的訂單紀錄。</p>
            )
          ) : null}
        </form>

        <form onSubmit={handleIdSubmit} className="space-y-3 border-t border-line pt-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink">或直接輸入訂單編號</label>
            <input
              type="text"
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              placeholder="例如：ORD-12345"
              className="h-10 w-full rounded-sm border border-line bg-paper px-3 text-sm text-ink"
              required
            />
          </div>
          <button
            type="submit"
            className="h-10 w-full rounded-sm bg-ink text-sm font-medium text-paper"
          >
            以編號查詢
          </button>
        </form>

        <div className="text-center">
          <Link href="/" className="text-xs text-ink/70 underline">
            回到點餐頁
          </Link>
        </div>
      </div>
    </main>
  );
}
