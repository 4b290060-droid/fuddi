"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ClosedDatesCalendar, type ClosedDateItem } from "@/components/closed-dates-calendar";
import { Input } from "@/components/ui/input";

type OrderingMode = "OPEN" | "PAUSED" | "CLOSED";
type AdminTab = "orders" | "inventory" | "revenue" | "history";

export type AdminOrderItem = {
  id: number;
  menuItemId: number;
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
  lineUserId: string | null;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  createdAt: string;
  updatedAt: string;
  items: AdminOrderItem[];
};

export type MenuItemRow = {
  id: number;
  name: string;
  price: number;
  isAvailable: boolean;
  unavailableUntil?: string | Date | null;
  categoryId: number;
  sortOrder?: number;
  imageUrl?: string | null;
};

export type CategoryRow = {
  id: number;
  name: string;
  sortOrder?: number;
  items?: MenuItemRow[];
};

export type BlockedPhoneRow = {
  id: number | string;
  phone: string;
  reason?: string | null;
  noShowCount?: number;
  isActive?: boolean;
  createdAt?: string;
};

export type RevenueSummary = {
  todayAmount?: number;
  todayCount?: number;
  weekAmount?: number;
  weekCount?: number;
  monthAmount?: number;
  monthCount?: number;
  avgOrderValue?: number;
  pickupAmount?: number;
  deliveryAmount?: number;
  revenueToday?: number;
  revenue7d?: number;
  revenue30d?: number;
  orderCountToday?: number;
  orderCount7d?: number;
  orderCount30d?: number;
  cancelledCount30d?: number;
  pickupRevenue30d?: number;
  deliveryRevenue30d?: number;
  avgOrderValue30d?: number;
};

export type AdminDashboardProps = {
  initialOrders?: AdminOrder[];
  initialCategories?: CategoryRow[];
  usingDefaultPasscode?: boolean;
  initialStoreStatus?: {
    orderingMode?: OrderingMode | string;
    statusNote?: string | null;
  };
};

const ORDER_STATUS_LABEL: Record<string, string> = {
  PENDING: "待處理",
  PREPARING: "製作中",
  READY: "可取餐",
  OUT_FOR_DELIVERY: "外送中",
  COMPLETED: "已完成",
  CANCELLED: "已取消",
};

const NEXT_STATUSES_BY_TYPE: Record<string, Record<string, string[]>> = {
  PICKUP: {
    PENDING: ["PREPARING", "CANCELLED"],
    PREPARING: ["READY", "CANCELLED"],
    READY: ["COMPLETED", "CANCELLED"],
    OUT_FOR_DELIVERY: ["COMPLETED", "CANCELLED"],
    COMPLETED: [],
    CANCELLED: [],
  },
  DELIVERY: {
    PENDING: ["PREPARING", "CANCELLED"],
    PREPARING: ["OUT_FOR_DELIVERY", "CANCELLED"],
    OUT_FOR_DELIVERY: ["COMPLETED", "CANCELLED"],
    READY: ["COMPLETED", "CANCELLED"],
    COMPLETED: [],
    CANCELLED: [],
  },
};

function normalizeOrderingMode(raw?: string | null): OrderingMode {
  if (raw === "PAUSED" || raw === "CLOSED" || raw === "OPEN") return raw;
  return "OPEN";
}

function formatMoney(amount?: number) {
  return `NT$${(amount ?? 0).toLocaleString("zh-TW")}`;
}

function formatDateTime(raw?: string) {
  if (!raw) return "-";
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

let cachedMusic1: HTMLAudioElement | null = null;
let cachedMusic2: HTMLAudioElement | null = null;
let escalationTimer: number | null = null;
let isEscalationActive = false;
let alertEpoch = 0;
let sharedAudioCtx: AudioContext | null = null;

function getUnlockedAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === "suspended") {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function unlockOrderAlertAudio() {
  getUnlockedAudioContext();
  try {
    if (!cachedMusic1) {
      cachedMusic1 = new Audio("/sounds/music-2.mp3?v=20261224184928");
      cachedMusic1.preload = "auto";
    }
    if (!cachedMusic2) {
      cachedMusic2 = new Audio("/sounds/music-1.mp3?v=20261224184928");
      cachedMusic2.preload = "auto";
    }
  } catch {
    // 忽略建立例外
  }
}

function playFallbackAlertTone(ctx: AudioContext) {
  const now = ctx.currentTime;
  const notes = [
    { freq: 987.77, start: 0, dur: 0.14, peak: 0.35 },
    { freq: 1318.51, start: 0.16, dur: 0.22, peak: 0.38 },
    { freq: 987.77, start: 0.5, dur: 0.14, peak: 0.35 },
    { freq: 1318.51, start: 0.66, dur: 0.34, peak: 0.4 },
  ];

  for (const n of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(n.freq, now + n.start);
    gain.gain.setValueAtTime(0.001, now + n.start);
    gain.gain.exponentialRampToValueAtTime(n.peak, now + n.start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + n.start);
    osc.stop(now + n.start + n.dur + 0.03);
  }
}

function playSynthFallback() {
  if (typeof window === "undefined") return;
  try {
    const ctx = getUnlockedAudioContext();
    if (!ctx) return;
    playFallbackAlertTone(ctx);
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate([180, 90, 180]);
    }
  } catch {
    // 忽略未解鎖音訊例外
  }
}

function stopOrderAlertLoop() {
  alertEpoch += 1;
  isEscalationActive = false;
  if (escalationTimer !== null) {
    window.clearTimeout(escalationTimer);
    escalationTimer = null;
  }
  for (const el of [cachedMusic1, cachedMusic2]) {
    if (!el) continue;
    el.pause();
    el.currentTime = 0;
    el.loop = false;
  }
}

function playTrackWithPriority(
  track: "music1" | "music2",
  epoch: number,
  loop: boolean,
) {
  unlockOrderAlertAudio();
  const el = track === "music1" ? cachedMusic1 : cachedMusic2;
  const other = track === "music1" ? cachedMusic2 : cachedMusic1;
  if (other) {
    other.pause();
    other.currentTime = 0;
    other.loop = false;
  }
  if (!el) {
    if (epoch === alertEpoch) playSynthFallback();
    return;
  }
  el.loop = loop;
  el.volume = 1;
  el.currentTime = 0;
  void el.play().catch(() => {
    if (epoch === alertEpoch) playSynthFallback();
  });
}

function playDingDongChime() {
  if (typeof window === "undefined") return;
  stopOrderAlertLoop();
  const epoch = alertEpoch;
  playTrackWithPriority("music1", epoch, true);
}

function startTwoStageOrderAlert(hasUnconfirmed: () => boolean) {
  if (typeof window === "undefined") return;

  stopOrderAlertLoop();
  const epoch = alertEpoch;
  isEscalationActive = true;

  playTrackWithPriority("music1", epoch, false);

  escalationTimer = window.setTimeout(() => {
    escalationTimer = null;
    if (epoch !== alertEpoch || !isEscalationActive) return;

    if (!hasUnconfirmed()) {
      stopOrderAlertLoop();
      return;
    }

    playTrackWithPriority("music2", epoch, true);
  }, 3000);
}
export function AdminDashboard({
  initialOrders = [],
  initialCategories = [],
  usingDefaultPasscode = false,
  initialStoreStatus,
}: AdminDashboardProps) {
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<AdminTab>("orders");
  const [orders, setOrders] = useState<AdminOrder[]>(initialOrders);
  const latestOrdersRef = useRef<AdminOrder[]>(orders);
  latestOrdersRef.current = orders;
  const [expandedOrderId, setExpandedOrderId] = useState<number | null>(null);
  const [categories, setCategories] = useState<CategoryRow[]>(initialCategories);
  const [priceDrafts, setPriceDrafts] = useState<Record<number, string>>(() => {
    const map: Record<number, string> = {};
    for (const cat of initialCategories) {
      for (const item of cat.items ?? []) {
        map[item.id] = String(item.price);
      }
    }
    return map;
  });
  const [newItemCategoryId, setNewItemCategoryId] = useState<number>(
    initialCategories[0]?.id ?? 0,
  );
  const [newItemName, setNewItemName] = useState("");
  const [newItemPrice, setNewItemPrice] = useState("");
  const [newItemAvailable, setNewItemAvailable] = useState(true);
  const [creatingItem, setCreatingItem] = useState(false);
  const [menuFeedback, setMenuFeedback] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<number | "ALL">("ALL");
  const [blockedPhones, setBlockedPhones] = useState<BlockedPhoneRow[]>([]);
  const [newPhone, setNewPhone] = useState("");
  const [newReason, setNewReason] = useState("");

  const [revenue, setRevenue] = useState<RevenueSummary | null>(null);
  const [orderingMode, setOrderingMode] = useState<OrderingMode>(
    normalizeOrderingMode(initialStoreStatus?.orderingMode),
  );
  const [statusNote, setStatusNote] = useState(initialStoreStatus?.statusNote ?? "");
  const [savingStoreStatus, setSavingStoreStatus] = useState(false);
  const [storeStatusMsg, setStoreStatusMsg] = useState<string | null>(null);

  const [newOrderAlert, setNewOrderAlert] = useState<AdminOrder[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundEnabledRef = useRef(true);
  const seenOrderIdsRef = useRef<Set<string>>(new Set());
  const acknowledgedOrderIdsRef = useRef<Set<string>>(new Set());

  const [cleanupMsg, setCleanupMsg] = useState<string | null>(null);
  const [closedDates, setClosedDates] = useState<ClosedDateItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(initialOrders.length === 0);
  const [busyId, setBusyId] = useState<number | string | null>(null);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  const handleUnauthorized = useCallback(() => {
    router.push("/admin/login");
  }, [router]);

  const syncNewOrderAlert = useCallback((list: AdminOrder[]) => {
    const pendingUnacked = list.filter((o) => {
      const id = String(o.id);
      return o.status === "PENDING" && !acknowledgedOrderIdsRef.current.has(id);
    });

    if (pendingUnacked.length === 0) {
      stopOrderAlertLoop();
      return;
    }

    const currentAlertIds = new Set(newOrderAlert.map((item) => String(item.id)));
    const trulyNewItems = pendingUnacked.filter(
      (item) => !currentAlertIds.has(String(item.id))
    );

    setNewOrderAlert((prev) => {
      const existingIds = new Set(prev.map((item) => String(item.id)));
      const merged = [...prev];
      for (const item of pendingUnacked) {
        if (!existingIds.has(String(item.id))) {
          merged.push(item);
        }
      }
      return merged;
    });

    if (trulyNewItems.length > 0 && soundEnabledRef.current) {
      startTwoStageOrderAlert(() =>
        latestOrdersRef.current.some((o) => o.status === "PENDING")
      );
    }
  }, [newOrderAlert]);
  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [ordersRes, revRes, menuRes, blockRes, storeRes] = await Promise.all([
        fetch("/api/admin/orders", { cache: "no-store" }),
        fetch("/api/admin/revenue", { cache: "no-store" }),
        fetch("/api/admin/menu-items", { cache: "no-store" }),
        fetch("/api/admin/blocked-phones", { cache: "no-store" }),
        fetch("/api/admin/store-status", { cache: "no-store" }),
      ]);

      if (ordersRes.status === 401) {
        handleUnauthorized();
        return;
      }

      if (ordersRes.ok) {
        const d = (await ordersRes.json()) as { orders?: AdminOrder[] } | AdminOrder[];
        const list = Array.isArray(d) ? d : Array.isArray(d.orders) ? d.orders : [];
        latestOrdersRef.current = list;
        setOrders(list);
        syncNewOrderAlert(list);
      }

      if (revRes.ok) {
        const d = (await revRes.json()) as { summary?: RevenueSummary } & RevenueSummary;
        setRevenue(d.summary ?? d ?? null);
      }

      if (menuRes.ok) {
        const d = (await menuRes.json()) as { categories?: CategoryRow[] };
        const cats = Array.isArray(d.categories) ? d.categories : [];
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
        const d = (await blockRes.json()) as
          | {
              phones?: BlockedPhoneRow[];
              blockedPhones?: BlockedPhoneRow[];
              items?: BlockedPhoneRow[];
            }
          | BlockedPhoneRow[];
        const list = Array.isArray(d)
          ? d
          : d.blockedPhones ?? d.phones ?? d.items ?? [];
        setBlockedPhones(Array.isArray(list) ? list.filter((row: BlockedPhoneRow) => row.isActive !== false) : []);
      }

      if (storeRes.ok) {
        const d = (await storeRes.json()) as {
          store?: { orderingMode?: string; statusNote?: string | null };
          orderingMode?: string;
          statusNote?: string | null;
        };
        const storeObj = d.store ?? d;
        setOrderingMode(normalizeOrderingMode(storeObj.orderingMode));
        setStatusNote(storeObj.statusNote ?? "");
      }
    } catch {
      setError("載入後台資料失敗，請稍後再試。");
    } finally {
      setLoading(false);
    }
  }, [handleUnauthorized, syncNewOrderAlert]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (active) void loadAll();
    void loadClosedDates();
    }, 0);
    const poll = setInterval(() => {
      if (active) void loadAll();
    }, 4000);
    return () => {
      active = false;
      clearTimeout(timer);
      clearInterval(poll);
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

  function handleAcknowledgeAlerts() {
    for (const item of newOrderAlert) {
      acknowledgedOrderIdsRef.current.add(String(item.id));
    }
    setNewOrderAlert([]);
  }

  async function handleSaveStoreStatus(nextMode: OrderingMode) {
    setSavingStoreStatus(true);
    setStoreStatusMsg(null);
    setError(null);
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
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        store?: { orderingMode?: string; statusNote?: string | null };
      };
      if (!res.ok) {
        setError(data.error ?? "更新營業狀態失敗。");
        return;
      }
      const savedMode = normalizeOrderingMode(data.store?.orderingMode ?? nextMode);
      setOrderingMode(savedMode);
      setStatusNote(data.store?.statusNote ?? statusNote.trim());
      setStoreStatusMsg("已更新營業狀態。");
    } catch {
      setError("網路異常，更新營業狀態失敗。");
    } finally {
      setSavingStoreStatus(false);
    }
  }

  async function updateOrderStatus(id: number, status: string) {
    setBusyId(`order-${id}`);
    setError(null);
    try {
       const res = await fetch(`/api/admin/orders/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "更新訂單狀態失敗。");
        return;
      }
      if (status !== "PENDING") {
        acknowledgedOrderIdsRef.current.add(String(id));
        stopOrderAlertLoop();
        setNewOrderAlert((prev) => prev.filter((item) => item.id !== id));
      }
      await loadAll();
    } catch {
      setError("網路異常，更新訂單狀態失敗。");
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkNoShow(order: AdminOrder) {
    setBusyId(`noshow-${order.id}`);
    setError(null);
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
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "記錄棄單失敗。");
        return;
      }
      await loadAll();
    } catch {
      setError("網路異常，記錄棄單失敗。");
    } finally {
      setBusyId(null);
    }
  }

  type AvailabilityMode = "AVAILABLE" | "30M" | "TODAY" | "MANUAL";

  function getNextTaipeiMidnightIso(now: Date = new Date()): string {
    const taipeiOffsetMs = 8 * 60 * 60 * 1000;
    const taipeiNow = new Date(now.getTime() + taipeiOffsetMs);
    taipeiNow.setUTCHours(24, 0, 0, 0);
    return new Date(taipeiNow.getTime() - taipeiOffsetMs).toISOString();
  }

  function formatUnavailableLabel(item: MenuItemRow): string {
    if (item.isAvailable) return "供應中";
    if (!item.unavailableUntil) return "已售完（手動恢復）";
    const until = new Date(item.unavailableUntil);
    if (Number.isNaN(until.getTime())) return "已售完";
    const diffMs = until.getTime() - Date.now();
    if (diffMs <= 0) return "已到期（待刷新）";
    const mins = Math.ceil(diffMs / 60000);
    if (mins <= 120) return `已售完（剩餘 ${mins} 分鐘）`;
    const taipeiStr = until.toLocaleTimeString("zh-TW", {
      timeZone: "Asia/Taipei",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    return `今日售完（${taipeiStr} 自動恢復）`;
  }

  async function setItemAvailability(item: MenuItemRow, mode: AvailabilityMode) {
    setBusyId(`avail-${item.id}`);
    setError(null);
    try {
      let payload: { isAvailable: boolean; unavailableUntil: string | null };
      if (mode === "AVAILABLE") {
        payload = { isAvailable: true, unavailableUntil: null };
      } else if (mode === "30M") {
        payload = {
          isAvailable: false,
          unavailableUntil: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        };
      } else if (mode === "TODAY") {
        payload = {
          isAvailable: false,
          unavailableUntil: getNextTaipeiMidnightIso(),
        };
      } else {
        payload = { isAvailable: false, unavailableUntil: null };
      }

      const res = await fetch(`/api/admin/menu-items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        item?: MenuItemRow;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "更新上下架狀態失敗。");
        return;
      }
      setCategories((prev) =>
        prev.map((cat) =>
          cat.id === item.categoryId && Array.isArray(cat.items)
            ? {
                ...cat,
                items: cat.items.map((m) =>
                  m.id === item.id
                    ? {
                        ...m,
                        ...(data.item ?? {}),
                        isAvailable: data.item?.isAvailable ?? payload.isAvailable,
                        unavailableUntil:
                          data.item?.unavailableUntil !== undefined
                            ? data.item.unavailableUntil
                            : payload.unavailableUntil,
                      }
                    : m
                ),
              }
            : cat
        )
      );

    } catch {
      setError("網路錯誤，無法更新上下架狀態。");
    } finally {
      setBusyId(null);
    }
  }
  const [bulkKeyword, setBulkKeyword] = useState("");
  const [appliedKeyword, setAppliedKeyword] = useState("");
  const [selectedBulkIds, setSelectedBulkIds] = useState<number[]>([]);
  const [collapsedCategories, setCollapsedCategories] = useState<Record<number, boolean>>({});
  const [bulkMode, setBulkMode] = useState<Exclude<AvailabilityMode, "AVAILABLE">>("TODAY");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [onlyUnavailable, setOnlyUnavailable] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | "ALL">("ALL");

  function buildAvailabilityPayload(mode: AvailabilityMode) {
    if (mode === "AVAILABLE") {
      return { isAvailable: true, unavailableUntil: null as string | null };
    }
    if (mode === "30M") {
      return {
        isAvailable: false,
        unavailableUntil: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      };
    }
    if (mode === "TODAY") {
      return {
        isAvailable: false,
        unavailableUntil: getNextTaipeiMidnightIso(),
      };
    }
    return { isAvailable: false, unavailableUntil: null as string | null };
  }

  function runKeywordSearch() {
    const kw = bulkKeyword.trim();
    if (kw.length < 2) {
      setError("請至少輸入 2 個字元再查詢。");
      return;
    }
    setError(null);
    setAppliedKeyword(kw);
    const ids: number[] = [];
    const lower = kw.toLowerCase();
    for (const cat of categories) {
      if (selectedCategoryId !== "ALL" && cat.id !== selectedCategoryId) continue;
      for (const item of cat.items ?? []) {
        if (!item.name.toLowerCase().includes(lower)) continue;
        if (onlyUnavailable && item.isAvailable && !item.unavailableUntil) continue;
        ids.push(item.id);
      }
    }
    setSelectedBulkIds(ids);
  }

  function clearKeywordSearch() {
    setBulkKeyword("");
    setAppliedKeyword("");
    setSelectedBulkIds([]);
    setError(null);
  }

  function getPreviewItems(): Array<{ categoryName: string; item: MenuItemRow }> {
    const kw = appliedKeyword.trim().toLowerCase();
    if (kw.length < 2) return [];
    const rows: Array<{ categoryName: string; item: MenuItemRow }> = [];
    for (const cat of categories) {
      if (selectedCategoryId !== "ALL" && cat.id !== selectedCategoryId) continue;
      for (const item of cat.items ?? []) {
        if (!item.name.toLowerCase().includes(kw)) continue;
        if (onlyUnavailable && item.isAvailable && !item.unavailableUntil) continue;
        rows.push({ categoryName: cat.name, item });
      }
    }
    return rows;
  }
  function getMatchedBulkItems(): MenuItemRow[] {
    const kw = bulkKeyword.trim().toLowerCase();
    if (kw.length < 2) return [];
    const list: MenuItemRow[] = [];
    for (const cat of categories) {
      if (selectedCategoryId !== "ALL" && cat.id !== selectedCategoryId) continue;
      for (const item of cat.items ?? []) {
        if (item.name.toLowerCase().includes(kw)) {
          list.push(item);
        }
      }
    }
    return list;
  }

  function toggleBulkItem(id: number) {
    setSelectedBulkIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function selectAllPreviewItems() {
    const ids = getPreviewItems().map(({ item }) => item.id);
    setSelectedBulkIds(ids);
  }

  function clearPreviewSelection() {
    setSelectedBulkIds([]);
  }
  async function applyBulkAvailability(targetMode: "SOLD_OUT" | "RESTORE") {
    const kw = bulkKeyword.trim();
    if (kw.length < 2) {
      setError("請至少輸入 2 個字元再執行批次操作。");
      return;
    }
    const previewRows = getPreviewItems();
    const matchedSource =
      previewRows.length > 0
        ? previewRows
            .filter(({ item }) => selectedBulkIds.includes(item.id))
            .map(({ item }) => item)
        : getMatchedBulkItems();
    if (previewRows.length > 0 && matchedSource.length === 0) {
      setError("請先勾選至少 1 項要操作的品項。");
      return;
    }
    const matched = matchedSource;
    const candidates =
      targetMode === "RESTORE"
        ? matched.filter((i) => !i.isAvailable || Boolean(i.unavailableUntil))
        : matched.filter((i) => i.isAvailable);

    if (candidates.length === 0) {
      setError(
        targetMode === "RESTORE"
          ? "符合關鍵字的品項目前皆已供應中。"
          : "符合關鍵字的品項目前皆已售完。"
      );
      return;
    }

    const modeLabel =
      targetMode === "RESTORE"
        ? "恢復供應"
        : bulkMode === "30M"
          ? "關閉 30 分鐘"
          : bulkMode === "TODAY"
            ? "今日無法供應"
            : "售完直到再次開啟";

    const ok = window.confirm(
      `確定將「${kw}」符合的 ${candidates.length} 項餐點設為「${modeLabel}」嗎？`
    );
    if (!ok) return;

    const effectiveMode: AvailabilityMode =
      targetMode === "RESTORE" ? "AVAILABLE" : bulkMode;
    const payload = buildAvailabilityPayload(effectiveMode);

    setBulkBusy(true);
    setError(null);
    const failedNames: string[] = [];
    const updatedMap = new Map<number, MenuItemRow>();

    try {
      const results = await Promise.allSettled(
        candidates.map(async (item) => {
          const res = await fetch(`/api/admin/menu-items/${item.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          if (res.status === 401) {
            handleUnauthorized();
            throw new Error("UNAUTHORIZED");
          }
          const data = (await res.json().catch(() => ({}))) as {
            item?: MenuItemRow;
            error?: string;
          };
          if (!res.ok) {
            throw new Error(data.error ?? item.name);
          }
          updatedMap.set(item.id, {
            ...item,
            ...(data.item ?? {}),
            isAvailable: data.item?.isAvailable ?? payload.isAvailable,
            unavailableUntil:
              data.item?.unavailableUntil !== undefined
                ? data.item.unavailableUntil
                : payload.unavailableUntil,
          });
        })
      );

      for (let i = 0; i < results.length; i++) {
        if (results[i].status === "rejected") {
          const reason = (results[i] as PromiseRejectedResult).reason;
          if (reason?.message !== "UNAUTHORIZED") {
            failedNames.push(candidates[i].name);
          }
        }
      }

      if (updatedMap.size > 0) {
        setCategories((prev) =>
          prev.map((cat) => ({
            ...cat,
            items: (cat.items ?? []).map((m) => updatedMap.get(m.id) ?? m),
          }))
        );
      }

      if (failedNames.length > 0) {
        setError(`部分品項更新失敗：${failedNames.join("、")}`);
      }
    } finally {
      setBulkBusy(false);
    }
  }
  async function savePrice(item: MenuItemRow) {
    const nextPrice = Number(priceDrafts[item.id]);
    if (!Number.isInteger(nextPrice) || nextPrice < 0) {
      setError("請輸入有效的整數價格。");
      return;
    }
    setBusyId(`price-${item.id}`);
    setError(null);
    try {
      const res = await fetch(`/api/admin/menu-items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ price: nextPrice }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "更新價格失敗。");
        return;
      }
      await loadAll();
    } catch {
      setError("網路異常，更新價格失敗。");
    } finally {
      setBusyId(null);
    }
  }
  async function handleCreateMenuItem(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMenuFeedback(null);

    const parsedPrice = Number(newItemPrice);
    if (!newItemCategoryId || !newItemName.trim()) {
      setError("請選擇分類並輸入餐點名稱。");
      return;
    }
    if (!Number.isInteger(parsedPrice) || parsedPrice < 0) {
      setError("請輸入有效的整數價格。");
      return;
    }

    setCreatingItem(true);
    try {
      const res = await fetch("/api/admin/menu-items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: newItemCategoryId,
          name: newItemName.trim(),
          price: parsedPrice,
          isAvailable: newItemAvailable,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        item?: MenuItemRow;
      };
      if (!res.ok) {
        setError(data.error || "新增餐點失敗。");
        return;
      }

      if (data.item) {
        const created = data.item;
        setCategories((prev) =>
          prev.map((cat) =>
            cat.id === created.categoryId
              ? { ...cat, items: [...(cat.items ?? []), created] }
              : cat,
          ),
        );
        setPriceDrafts((prev) => ({
          ...prev,
          [created.id]: String(created.price),
        }));
      }

      setNewItemName("");
      setNewItemPrice("");
      setNewItemAvailable(true);
      setMenuFeedback("已新增餐點，預設套用 Logo 圖片。");
    } catch {
      setError("新增餐點時發生網路錯誤。");
    } finally {
      setCreatingItem(false);
    }
  }

  async function loadClosedDates() {
    try {
      const res = await fetch("/api/admin/closed-dates", { cache: "no-store" });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { closedDates?: ClosedDateItem[] };
      setClosedDates(Array.isArray(data.closedDates) ? data.closedDates : []);
    } catch {
      // ????????
    }
  }

  async function handleToggleClosedDate(
    date: string,
    isCurrentlyClosed: boolean,
    reason: string | null,
    period?: "FULL" | "AM" | "PM",
  ) {
    setBusyId("closed-dates");
    setError(null);
    try {
      const res = isCurrentlyClosed
        ? await fetch(`/api/admin/closed-dates?date=${encodeURIComponent(date)}`, {
            method: "DELETE",
          })
        : await fetch("/api/admin/closed-dates", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              date,
              reason,
              period: period === "AM" || period === "PM" ? period : "FULL",
            }),
          });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "????????");
        return;
      }
      await loadClosedDates();
    } catch {
      setError("?????????????");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCleanupOrders(mode: "30d" | "all_history") {
    setBusyId("cleanup");
    setCleanupMsg(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/orders/cleanup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        deletedOrders?: number;
        deletedCount?: number;
      };
      if (!res.ok) {
        setCleanupMsg(data.error ?? "清理失敗。");
        return;
      }
      const deleted = data.deletedOrders ?? data.deletedCount ?? 0;
      setCleanupMsg(
        mode === "all_history"
          ? `已立即清除 ${deleted} 筆歷史訂單。`
          : `已清理 ${deleted} 筆 30 天前訂單。`,
      );
      await loadAll();
    } catch {
      setCleanupMsg("網路異常，清理失敗。");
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
        body: JSON.stringify({
          phone: newPhone.trim(),
          reason: newReason.trim() || undefined,
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "封鎖電話失敗。");
        return;
      }
      setNewPhone("");
      setNewReason("");
      await loadAll();
    } catch {
      setError("網路異常，封鎖電話失敗。");
    } finally {
      setBusyId(null);
    }
  }

  async function handleUnblockPhone(id: number | string) {
    setBusyId(`unblock-${id}`);
    setError(null);
    try {
      const res = await fetch("/api/admin/blocked-phones", {
  method: "PATCH",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ id: Number(id), isActive: false }),
});
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "解除封鎖失敗。");
        return;
      }
      await loadAll();
    } catch {
      setError("網路異常，解除封鎖失敗。");
    } finally {
      setBusyId(null);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.push("/admin/login");
  }

  const modeBadgeLabel =
    orderingMode === "OPEN"
      ? "營業中"
      : orderingMode === "PAUSED"
        ? "暫不接單"
        : "休息中";

  void seenOrderIdsRef;

  return (
    <div className="paper-texture min-h-screen bg-paper text-ink">
      <header className="sticky top-0 z-20 border-b border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <img
              src="/logo.png"
              alt="富地食堂"
              className="h-10 w-10 rounded-full border border-line object-cover"
            />
            <div>
              <p className="text-[11px] tracking-[0.22em] text-ink-muted">
                FOODIE ADMIN
              </p>
              <h1 className="font-serif-title text-lg font-bold text-ink">
                店家管理後台
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-sm border border-line bg-paper-deep px-2.5 py-1 text-xs text-ink">
              目前狀態：{modeBadgeLabel}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                if (next) playDingDongChime();
              }}
            >
              {soundEnabled ? "音效：開啟" : "音效：靜音"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={loading || busyId !== null}
              onClick={() => void loadAll()}
            >
              全部重新整理
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handleLogout()}
            >
              登出
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        {usingDefaultPasscode && (
          <div className="rounded-sm border border-seal/40 bg-paper-deep px-4 py-2.5 text-xs text-seal">
            提醒：目前使用預設後台通關碼，正式上線前請務必在環境變數設定自訂的{" "}
            <code>ADMIN_PASSCODE</code>。
          </div>
        )}

        {error && (
          <div className="rounded-sm border border-seal bg-paper-deep px-4 py-3 text-sm text-seal">
            {error}
          </div>
        )}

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
              className="w-64"
            />
          </div>
          <ClosedDatesCalendar
  closedDates={closedDates}
  busy={busyId === "closed-dates"}
  onToggleDate={handleToggleClosedDate}
/>
        </section>

        <nav className="flex flex-wrap gap-2 border-b border-line pb-3">
          <Button
            type="button"
            size="sm"
            variant={activeTab === "orders" ? "seal" : "outline"}
            onClick={() => setActiveTab("orders")}
          >
            即時訂單（{activeOrders.length}）
          </Button>
          <Button
            type="button"
            size="sm"
            variant={activeTab === "inventory" ? "seal" : "outline"}
            onClick={() => setActiveTab("inventory")}
          >
            庫存管理（{totalMenuCount}）
          </Button>
          <Button
            type="button"
            size="sm"
            variant={activeTab === "revenue" ? "seal" : "outline"}
            onClick={() => setActiveTab("revenue")}
          >
            營業額
          </Button>
          <Button
            type="button"
            size="sm"
            variant={activeTab === "history" ? "seal" : "outline"}
            onClick={() => setActiveTab("history")}
          >
            歷史訂單（{historyOrders.length}）
          </Button>
        </nav>

        {loading && orders.length === 0 && categories.length === 0 ? (
          <div className="rounded-sm border border-line bg-paper p-8 text-center text-sm text-ink-muted">
            載入後台資料中...
          </div>
        ) : activeTab === "orders" ? (
          <div className="space-y-6">
            <section className="space-y-3">
              <h2 className="font-serif-title text-lg font-bold">進行中訂單</h2>
              {activeOrders.length === 0 ? (
                <div className="rounded-sm border border-line bg-paper p-6 text-sm text-ink-muted">
                  目前沒有進行中的訂單。
                </div>
              ) : (
                <div className="grid gap-3">
                  {activeOrders.map((order) => {
                    const nextStatuses =
                      NEXT_STATUSES_BY_TYPE[order.type]?.[order.status] ?? [];
                    const isExpanded = expandedOrderId === order.id;
                    return (
                      <article
                        key={order.id}
                        className="rounded-sm border border-line bg-paper p-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line pb-2.5">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold">#{order.id}</span>
                              <span className="rounded-sm bg-paper-deep px-2 py-0.5 text-xs">
                                {order.type === "DELIVERY" ? "外送" : "自取"}
                              </span>
                              <span className="rounded-sm bg-seal px-2 py-0.5 text-xs text-paper">
                                {ORDER_STATUS_LABEL[order.status] ?? order.status}
                              </span>
                              <span className="text-xs text-ink-muted">
                                {formatDateTime(order.createdAt)}
                              </span>
                            </div>
                            <p className="mt-1 text-sm text-ink">
                              {order.customerName} · {order.customerPhone}
                            </p>
                            <p className="text-xs text-ink-muted">
                              {order.type === "DELIVERY"
                                ? `地址：${order.deliveryAddress ?? "-"}`
                                : `取餐時間：${order.pickupTime ?? "-"}`}
                              {order.lineUserId ? ` · LINE: ${order.lineUserId}` : ""}
                            </p>
                            {order.note && (
                              <p className="mt-1 text-xs text-seal">備註：{order.note}</p>
                            )}
                          </div>
                          <div className="text-right">
                            <p className="font-bold text-ink">
                              {formatMoney(order.totalAmount)}
                            </p>
                            <p className="text-xs text-ink-muted">
                              小計 {formatMoney(order.subtotal)} / 運費{" "}
                              {formatMoney(order.deliveryFee)}
                            </p>
                          </div>
                        </div>

                        <ul className="my-2.5 space-y-1 text-sm">
                          {order.items.map((item) => (
                            <li key={item.id} className="flex justify-between">
                              <span>
                                {item.name} × {item.quantity}
                              </span>
                              <span className="text-ink-muted">
                                {formatMoney(item.subtotal)}
                              </span>
                            </li>
                          ))}
                        </ul>

                        {isExpanded && (
                          <div className="my-2.5 space-y-1 rounded-sm border border-line bg-paper-deep/60 p-3 text-xs text-ink-muted">
                            <p>下單時間：{formatDateTime(order.createdAt)}</p>
                            <p>更新時間：{formatDateTime(order.updatedAt)}</p>
                            <p>預約時段：{order.pickupTime ?? "-"}</p>
                            <p>外送地址：{order.deliveryAddress ?? "-"}</p>
                            <p>LINE User ID：{order.lineUserId ?? "未綁定"}</p>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-2">
                          {nextStatuses.map((next) => (
                            <Button
                              key={next}
                              type="button"
                              size="sm"
                              variant={next === "CANCELLED" ? "outline" : "seal"}
                              disabled={busyId !== null}
                              onClick={() => void updateOrderStatus(order.id, next)}
                            >
                              改為 {ORDER_STATUS_LABEL[next] ?? next}
                            </Button>
                          ))}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setExpandedOrderId(isExpanded ? null : order.id)
                            }
                          >
                            {isExpanded ? "收合詳情" : "查看詳情"}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busyId !== null}
                            onClick={() => void handleMarkNoShow(order)}
                          >
                            記棄單一次
                          </Button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="space-y-3 rounded-sm border border-line bg-paper p-4">
              <h2 className="font-serif-title text-lg font-bold">棄單電話黑名單</h2>
              <form
                onSubmit={(e) => void handleBlockPhone(e)}
                className="flex flex-wrap items-center gap-2"
              >
                <Input
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="電話號碼（例：0912345678）"
                  className="w-48"
                />
                <Input
                  value={newReason}
                  onChange={(e) => setNewReason(e.target.value)}
                  placeholder="封鎖原因（選填）"
                  className="w-64"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="seal"
                  disabled={busyId !== null}
                >
                  加入黑名單
                </Button>
              </form>

              {blockedPhones.length === 0 ? (
                <p className="text-xs text-ink-muted">目前沒有封鎖電話紀錄。</p>
              ) : (
                <div className="divide-y divide-line text-sm">
                  {blockedPhones.map((row) => (
                    <div
                      key={String(row.id)}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <div>
                        <span className="font-medium">{row.phone}</span>
                        {typeof row.noShowCount === "number" && (
                          <span className="ml-2 text-xs text-ink-muted">
                            棄單 {row.noShowCount} 次
                          </span>
                        )}
                        {row.reason && (
                          <span className="ml-2 text-xs text-seal">
                            （{row.reason}）
                          </span>
                        )}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyId !== null}
                        onClick={() => void handleUnblockPhone(row.id)}
                      >
                        解除
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : activeTab === "inventory" ? (
          <section className="space-y-4">
          {/* bulkKeyword 批次工具列 */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-line bg-paper-deep/60 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={bulkKeyword}
                onChange={(e) => setBulkKeyword(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); runKeywordSearch(); } }}
                placeholder="關鍵字（如：咖哩、雞排，至少 2 字）"
                className="w-56 rounded-sm border border-line bg-paper px-2.5 py-1.5 text-xs text-ink"
              />
              <Button size="sm" variant="outline" disabled={bulkBusy || busyId !== null} onClick={runKeywordSearch}>查詢</Button>
              <Button size="sm" variant="ghost" disabled={bulkBusy || busyId !== null} onClick={clearKeywordSearch}>清除</Button>
              <select
                aria-label="篩選分類"
                value={selectedCategoryId}
                onChange={(e) => setSelectedCategoryId(e.target.value === "ALL" ? "ALL" : Number(e.target.value))}
                className="rounded-sm border border-line bg-paper px-2 py-1.5 text-xs text-ink"
              >
                <option value="ALL">全部分類</option>
                {categories.map((cat) => (<option key={cat.id} value={cat.id}>{cat.name}</option>))}
              </select>
              <label className="flex items-center gap-1.5 text-xs text-ink">
                <input type="checkbox" checked={onlyUnavailable} onChange={(e) => setOnlyUnavailable(e.target.checked)} />
                只看已售完
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-ink-muted">
                {bulkKeyword.trim().length >= 2 ? `符合 ${getMatchedBulkItems().length} 項` : "輸入關鍵字可批次操作"}
              </span>
              <select
                aria-label="批次售完模式"
                value={bulkMode}
                disabled={bulkBusy || busyId !== null}
                onChange={(e) => setBulkMode(e.target.value as Exclude<AvailabilityMode, "AVAILABLE">)}
                className="rounded-sm border border-line bg-paper px-2 py-1.5 text-xs text-ink"
              >
                <option value="TODAY">今日無法供應</option>
                <option value="30M">關閉 30 分鐘</option>
                <option value="MANUAL">直到再次開啟</option>
              </select>
              <Button size="sm" variant="seal" disabled={bulkBusy || busyId !== null || bulkKeyword.trim().length < 2} onClick={() => void applyBulkAvailability("SOLD_OUT")}>
                一鍵設為售完
              </Button>
              <Button size="sm" variant="outline" disabled={bulkBusy || busyId !== null || bulkKeyword.trim().length < 2} onClick={() => void applyBulkAvailability("RESTORE")}>
                一鍵恢復供應
              </Button>
            </div>
          </div>
          {appliedKeyword.trim().length >= 2 && (
            <div className="mt-2 rounded-sm border border-line bg-paper p-2.5">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                <span>
                  查詢「{appliedKeyword}」結果：{getPreviewItems().length} 項（已選 {selectedBulkIds.length} 項）
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={selectAllPreviewItems}
                    className="underline hover:text-ink"
                  >
                    全選
                  </button>
                  <button
                    type="button"
                    onClick={clearPreviewSelection}
                    className="underline hover:text-ink"
                  >
                    取消全選
                  </button>
                </div>
              </div>
              {getPreviewItems().length === 0 ? (
                <p className="text-xs text-ink-muted">沒有符合的品項。</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {getPreviewItems().map(({ categoryName, item }) => {
                    const checked = selectedBulkIds.includes(item.id);
                    return (
                      <label
                        key={item.id}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-sm border px-2 py-1 text-xs transition ${
                          checked
                            ? "border-seal/60 bg-seal/10 text-ink"
                            : "border-line bg-paper-deep/50 text-ink-muted"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleBulkItem(item.id)}
                          className="accent-seal"
                        />
                        <span className="text-ink-muted">[{categoryName}]</span>
                        <span className="text-ink">{item.name}</span>
                        <span className={item.isAvailable ? "text-emerald-700" : "text-seal"}>
                          ({formatUnavailableLabel(item)})
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant={categoryFilter === "ALL" ? "seal" : "outline"}
                onClick={() => setCategoryFilter("ALL")}
              >
                全部分類
              </Button>
              {categories.map((cat) => (
                <Button
                  key={cat.id}
                  type="button"
                  size="sm"
                  variant={categoryFilter === cat.id ? "seal" : "outline"}
                  onClick={() => setCategoryFilter(cat.id)}
                >
                  {cat.name}
                </Button>
              ))}
            </div>

                        <form
              onSubmit={(e) => void handleCreateMenuItem(e)}
              className="grid gap-3 rounded-sm border border-line bg-paper p-4 md:grid-cols-5"
            >
              <select
                value={newItemCategoryId}
                onChange={(e) => setNewItemCategoryId(Number(e.target.value))}
                className="rounded-sm border border-line bg-paper-deep px-3 py-2 text-sm"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="餐點名稱"
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                className="rounded-sm border border-line bg-paper-deep px-3 py-2 text-sm"
              />
              <input
                type="number"
                min={0}
                step={1}
                placeholder="價格"
                value={newItemPrice}
                onChange={(e) => setNewItemPrice(e.target.value)}
                className="rounded-sm border border-line bg-paper-deep px-3 py-2 text-sm"
              />
              <label className="flex items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={newItemAvailable}
                  onChange={(e) => setNewItemAvailable(e.target.checked)}
                />
                立即上架
              </label>
              <div className="flex items-center">
                <Button type="submit" disabled={creatingItem} className="w-full">
                  {creatingItem ? "新增中..." : "新增餐點"}
                </Button>
              </div>
              {menuFeedback ? (
                <p className="text-xs text-ink-muted md:col-span-5">
                  {menuFeedback}
                </p>
              ) : null}
            </form>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                <span>分類清單（點擊分類標題可展開／收合）</span>
                <div className="flex items-center gap-3">
                  <button type="button" className="underline hover:text-ink" onClick={() => setCollapsedCategories({})}>全部展開</button>
                  <button type="button" className="underline hover:text-ink" onClick={() => {
                    const next: Record<number, boolean> = {};
                    for (const c of visibleCategories) next[c.id] = true;
                    setCollapsedCategories(next);
                  }}>全部收合</button>
                </div>
              </div>
              {visibleCategories.map((cat) => {
                const allItems = cat.items ?? [];
                const soldOutCount = allItems.filter((i) => !i.isAvailable || Boolean(i.unavailableUntil)).length;
                const kw = appliedKeyword.trim().toLowerCase();
                const filteredItems = allItems.filter((item) => {
                  if (onlyUnavailable && item.isAvailable && !item.unavailableUntil) return false;
                  if (kw.length >= 2 && !item.name.toLowerCase().includes(kw)) return false;
                  return true;
                });
                const hasDefaultOpen = soldOutCount > 0 || kw.length >= 2;
                const isCollapsed = collapsedCategories[cat.id] ?? !hasDefaultOpen;
                if (onlyUnavailable && filteredItems.length === 0) return null;
                return (
                  <div key={cat.id} className="rounded-sm border border-line bg-paper p-3.5">
                    <button
                      type="button"
                      onClick={() => setCollapsedCategories((prev) => ({ ...prev, [cat.id]: !isCollapsed }))}
                      className="flex w-full items-center justify-between gap-2 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-ink-muted">{isCollapsed ? "▸" : "▾"}</span>
                        <h2 className="font-serif-title text-base font-bold">{cat.name}</h2>
                        <span className="rounded-sm bg-paper-deep px-2 py-0.5 text-xs text-ink-muted">
                          {filteredItems.length} 項
                        </span>
                        {soldOutCount > 0 && (
                          <span className="rounded-sm bg-seal/15 px-2 py-0.5 text-xs text-seal">
                            售完 {soldOutCount}
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-ink-muted">{isCollapsed ? "展開" : "收合"}</span>
                    </button>
                    {!isCollapsed && (
                      <div className="mt-2.5 divide-y divide-line">
                        {filteredItems.map((item) => (
                          <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                            <div className="flex items-center gap-2">
                              <span className="font-medium">{item.name}</span>
                              <span className={`rounded-sm px-2 py-0.5 text-xs ${item.isAvailable ? "bg-paper-deep text-ink" : "bg-seal/15 text-seal"}`}>
                                {formatUnavailableLabel(item)}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <Input
                                type="number"
                                value={priceDrafts[item.id] ?? String(item.price)}
                                onChange={(e) => setPriceDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                                className="w-24"
                              />
                              <Button type="button" size="sm" variant="outline" disabled={busyId !== null} onClick={() => void savePrice(item)}>
                                改價
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
          </section>
        ) : activeTab === "revenue" ? (
          <section className="space-y-4 rounded-sm border border-line bg-paper p-5">
            <h2 className="font-serif-title text-lg font-bold">營業額總覽</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-sm border border-line bg-paper-deep p-4">
  <p className="text-xs text-ink-muted">今日有效營業額</p>
  <p className="mt-1 text-xl font-bold">
    {formatMoney(revenue?.todayAmount ?? revenue?.revenueToday ?? 0)}
  </p>
  <p className="text-xs text-ink-muted">
    {revenue?.todayCount ?? revenue?.orderCountToday ?? 0} 筆
  </p>
</div>
<div className="rounded-sm border border-line bg-paper-deep p-4">
  <p className="text-xs text-ink-muted">近 7 天有效營業額</p>
  <p className="mt-1 text-xl font-bold">
    {formatMoney(revenue?.weekAmount ?? revenue?.revenue7d ?? 0)}
  </p>
  <p className="text-xs text-ink-muted">
    {revenue?.weekCount ?? revenue?.orderCount7d ?? 0} 筆
  </p>
</div>
<div className="rounded-sm border border-line bg-paper-deep p-4">
  <p className="text-xs text-ink-muted">近 30 天有效營業額</p>
  <p className="mt-1 text-xl font-bold">
    {formatMoney(revenue?.monthAmount ?? revenue?.revenue30d ?? 0)}
  </p>
  <p className="text-xs text-ink-muted">
    {revenue?.monthCount ?? revenue?.orderCount30d ?? 0} 筆 · 均單{" "}
    {formatMoney(revenue?.avgOrderValue ?? revenue?.avgOrderValue30d ?? 0)}
  </p>
</div>
</div>
<div className="flex flex-wrap gap-6 text-sm text-ink-muted">
  <span>
    自取小計：{formatMoney(revenue?.pickupAmount ?? revenue?.pickupRevenue30d ?? 0)}
  </span>
  <span>
    外送小計：{formatMoney(revenue?.deliveryAmount ?? revenue?.deliveryRevenue30d ?? 0)}
  </span>
</div>
          </section>
        ) : (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-line bg-paper p-4">
              <div>
                <h2 className="font-serif-title text-lg font-bold">歷史訂單</h2>
                <p className="text-xs text-ink-muted">
                  可清理 30 天前已結案或已取消的訂單。
                </p>
              </div>
              <div className="flex items-center gap-2">
                {cleanupMsg && (
                  <span className="text-xs text-ink-muted">{cleanupMsg}</span>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busyId !== null}
                  onClick={() => void handleCleanupOrders("30d")}
                >
                  清理 30 天前訂單
                </Button>
                <Button
                  type="button"
                  variant="seal"
                  size="sm"
                  disabled={busyId !== null}
                  onClick={() => {
                    if (
                      window.confirm(
                        "確定要立即清除所有「已完成 / 已取消」的歷史訂單與明細嗎？此操作無法復原。",
                      )
                    ) {
                      void handleCleanupOrders("all_history");
                    }
                  }}
                >
                  立即清除
                </Button>
              </div>
            </div>

            {historyOrders.length === 0 ? (
              <div className="rounded-sm border border-line bg-paper p-6 text-sm text-ink-muted">
                目前沒有歷史訂單。
              </div>
            ) : (
              <div className="grid gap-3">
                {historyOrders.map((order) => (
                  <article
                    key={order.id}
                    className="rounded-sm border border-line bg-paper p-4 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold">#{order.id}</span> ·{" "}
                        {order.customerName}（{order.customerPhone}）·{" "}
                        <span className="text-ink-muted">
                          {ORDER_STATUS_LABEL[order.status] ?? order.status}
                        </span>
                      </div>
                      <span className="font-bold">
                        {formatMoney(order.totalAmount)}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {newOrderAlert.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-sm border border-line bg-paper p-5 shadow-2xl">
            <p className="text-xs tracking-[0.2em] text-seal">NEW ORDER ALERT</p>
            <h2 className="font-serif-title mt-1 text-xl font-bold text-ink">
              有新訂單進來了
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              新增 {newOrderAlert.length} 筆待處理訂單，請按確認後關閉此視窗。
            </p>
            <ul className="mt-3 max-h-60 divide-y divide-dashed divide-line overflow-y-auto text-sm">
              {newOrderAlert.map((o) => (
                <li key={o.id} className="flex items-center justify-between py-2">
                  <span>
                    #{o.id} · {o.customerName}（{o.type === "DELIVERY" ? "外送" : "自取"}）
                  </span>
                  <span className="font-semibold text-seal">
                    {formatMoney(o.totalAmount)}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => playDingDongChime()}
              >
                再響一次
              </Button>
              <Button
                type="button"
                variant="seal"
                size="sm"
                onClick={handleAcknowledgeAlerts}
              >
                確認
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
