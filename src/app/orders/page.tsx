"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

const STORAGE_KEY = "fuddi_last_order_id";
const LAST_ORDER_EVENT = "fuddi:last-order-id";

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

export default function OrdersLookupPage() {
  const router = useRouter();
  const [orderId, setOrderId] = useState("");
  const lastOrderId = useSyncExternalStore(
    subscribeLastOrderId,
    getLastOrderIdSnapshot,
    () => null
  );

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = orderId.trim();
    if (!trimmed) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, trimmed);
      window.dispatchEvent(new Event(LAST_ORDER_EVENT));
    } catch {
      // ignore storage errors
    }
    router.push(`/orders/${encodeURIComponent(trimmed)}`);
  }

  return (
    <main className="mx-auto max-w-md px-4 py-10">
      <div className="rounded-sm border border-line bg-paper p-6">
        <p className="text-xs tracking-[0.18em] text-seal">ORDER LOOKUP</p>
        <h1 className="mt-1 text-xl font-bold text-ink">{"\u67e5\u8a62\u8a02\u55ae\u9032\u5ea6"}</h1>
        <p className="mt-2 text-sm text-ink/70">
          {"\u8f38\u5165\u8a02\u55ae\u7de8\u865f\u5373\u53ef\u524d\u5f80\u8a02\u55ae\u8ffd\u8e64\u9801\u9762\u3002"}
        </p>

        {lastOrderId ? (
          <div className="mt-4 rounded-sm border border-line/70 bg-[#fffaf8] p-3 text-sm">
            <div className="text-xs text-ink/60">{"\u6700\u8fd1\u4e00\u7b46\u8a02\u55ae"}</div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="font-mono font-semibold text-ink">#{lastOrderId}</span>
              <Link
                href={`/orders/${encodeURIComponent(lastOrderId)}`}
                className="rounded-sm bg-seal px-3 py-1.5 text-xs font-medium text-white"
              >
                {"\u8ffd\u8e64\u8a02\u55ae\u9032\u5ea6"}
              </Link>
            </div>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-5 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink">{"\u8a02\u55ae\u7de8\u865f"}</label>
            <input
              type="text"
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              placeholder={"\u4f8b\u5982\uff1aORD-12345"}
              className="h-10 w-full rounded-sm border border-line bg-paper px-3 text-sm text-ink"
              required
            />
          </div>
          <button
            type="submit"
            className="h-10 w-full rounded-sm bg-ink text-sm font-medium text-paper"
          >
            {"\u67e5\u8a62\u8a02\u55ae"}
          </button>
        </form>

        <div className="mt-4 text-center">
          <Link href="/" className="text-xs text-ink/70 underline">
            {"\u56de\u5230\u9ede\u9910\u9801"}
          </Link>
        </div>
      </div>
    </main>
  );
}
