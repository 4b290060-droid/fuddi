import { NextResponse } from "next/server";
import type { OrderType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { calculateOrderTotals, normalizeDeliveryFee } from "@/lib/pricing";
import {
  buildOrderCreatedNotification,
  formatOrderSummary,
} from "@/lib/order-summary";

const DELIVERY_MIN_SUBTOTAL = 300;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_ORDERS = 3;

const rateLimitStore = new Map<string, number[]>();

type CreateOrderBody = {
  type?: OrderType;
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  pickupTime?: string;
  note?: string;
  lineUserId?: string;
  website?: string; // honeypot
  totalAmount?: number; // intentionally ignored
  items?: Array<{ menuItemId?: number; quantity?: number }>;
};

function badRequest(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function checkRateLimit(key: string, now: number): boolean {
  const history = (rateLimitStore.get(key) ?? []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS,
  );
  if (history.length >= RATE_LIMIT_MAX_ORDERS) {
    rateLimitStore.set(key, history);
    return false;
  }
  history.push(now);
  rateLimitStore.set(key, history);
  return true;
}

export async function POST(request: Request) {
  let body: CreateOrderBody;
  try {
    body = (await request.json()) as CreateOrderBody;
  } catch {
    return badRequest("無效的 JSON 格式。");
  }

  if (body.website && body.website.trim().length > 0) {
    return badRequest("偵測到異常提交，請重新整理後再試。");
  }

  const type = body.type;
  if (type !== "PICKUP" && type !== "DELIVERY") {
    return badRequest("取餐方式必須是 PICKUP 或 DELIVERY。");
  }

  const customerName = body.customerName?.trim();
  const rawPhone = body.customerPhone?.trim() ?? "";
  const normalizedPhone = rawPhone.replace(/[-\s]/g, "");
  const deliveryAddress = body.deliveryAddress?.trim();
  const pickupTime = body.pickupTime?.trim();
  const note = body.note?.trim();
  const lineUserId = body.lineUserId?.trim();

  if (!customerName || customerName.length < 2) {
    return badRequest("請填寫有效的聯絡人姓名。");
  }
  if (!/^09\d{8}$/.test(normalizedPhone)) {
    return badRequest("請輸入有效的台灣手機號碼（09 開頭共 10 碼）。");
  }
  if (type === "DELIVERY" && (!deliveryAddress || deliveryAddress.length < 5)) {
    return badRequest("外送訂單請填寫完整外送地址。");
  }
  if (type === "PICKUP" && !pickupTime) {
    return badRequest("自取訂單請填寫預計取餐時間。");
  }

  const store = await prisma.storeConfig.findUnique({ where: { id: 1 } });
  if (store?.orderingMode === "PAUSED") {
    return badRequest("目前暫不接單，請稍後再試。", 409);
  }
  if (store?.orderingMode === "CLOSED") {
    return badRequest("目前休息中，暫停線上點餐。", 409);
  }

  const blocked = await prisma.blockedPhone.findUnique({
    where: { phone: normalizedPhone },
  });
  if (blocked?.isActive) {
    return badRequest("此電話目前無法使用線上訂餐，請洽店家。", 403);
  }

  const clientIp = getClientIp(request);
  const now = Date.now();
  if (
    !checkRateLimit(`ip:${clientIp}`, now) ||
    !checkRateLimit(`phone:${normalizedPhone}`, now)
  ) {
    return badRequest("短時間內下單次數過多，請稍後再試或直接來電訂餐。", 429);
  }

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) return badRequest("購物車是空的，請先選擇餐點。");

  const normalizedItems = rawItems.map((item) => ({
    menuItemId: Number(item.menuItemId),
    quantity: Number(item.quantity),
  }));

  for (const item of normalizedItems) {
    if (!Number.isInteger(item.menuItemId) || item.menuItemId <= 0) {
      return badRequest("餐點資料不正確。");
    }
    if (!Number.isInteger(item.quantity) || item.quantity <= 0 || item.quantity > 20) {
      return badRequest("單項餐點數量不正確（1-20）。");
    }
  }

  const menuItemIds = [...new Set(normalizedItems.map((i) => i.menuItemId))];
  const menuItems = await prisma.menuItem.findMany({
    where: { id: { in: menuItemIds }, isAvailable: true },
    select: { id: true, name: true, price: true },
  });

  if (menuItems.length !== menuItemIds.length) {
    return badRequest("部分餐點不存在或目前未上架，請重新整理菜單後再試。");
  }

  const menuMap = new Map(menuItems.map((m) => [m.id, m]));
  const orderItemsData = normalizedItems.map((item) => {
    const menu = menuMap.get(item.menuItemId)!;
    return {
      menuItemId: menu.id,
      name: menu.name,
      price: menu.price,
      quantity: item.quantity,
      subtotal: menu.price * item.quantity,
    };
  });

  const configuredFee = normalizeDeliveryFee(store?.deliveryFee);
  const totals = calculateOrderTotals(
    orderItemsData.map((i) => ({ price: i.price, quantity: i.quantity })),
    type,
    configuredFee,
  );

  if (type === "DELIVERY" && totals.subtotal < DELIVERY_MIN_SUBTOTAL) {
    return badRequest(
      `北港鎮外送需滿 NT$${DELIVERY_MIN_SUBTOTAL}（目前小計 NT$${totals.subtotal}）。`,
    );
  }

  const isOutsideBeigang =
    type === "DELIVERY" &&
    deliveryAddress &&
    !deliveryAddress.includes("北港");
  const mergedNote = isOutsideBeigang
    ? `[北港鎮外-待老闆確認外送與運費]${note ? ` ${note}` : ""}`
    : note || null;

  const order = await prisma.order.create({
    data: {
      type,
      status: "PENDING",
      customerName,
      customerPhone: normalizedPhone,
      deliveryAddress: type === "DELIVERY" ? deliveryAddress! : null,
      pickupTime: type === "PICKUP" ? pickupTime! : null,
      note: mergedNote,
      subtotal: totals.subtotal,
      deliveryFee: totals.deliveryFee,
      totalAmount: totals.totalAmount,
      lineUserId: lineUserId || null,
      items: { create: orderItemsData },
    },
    include: { items: true },
  });

  const summaryInput = {
    orderId: order.id,
    type: order.type,
    status: order.status,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    deliveryAddress: order.deliveryAddress,
    pickupTime: order.pickupTime,
    note: order.note,
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    totalAmount: order.totalAmount,
    lineUserId: order.lineUserId,
    items: order.items.map((i) => ({
      name: i.name,
      quantity: i.quantity,
      price: i.price,
      subtotal: i.subtotal,
    })),
  };

  const summary = formatOrderSummary(summaryInput);
  const notification = buildOrderCreatedNotification(summaryInput);

  // 建單不主動發 LINE Push（節省額度），由前端 /orders/[id] 輪詢或出餐／取消時推播
  return NextResponse.json(
    {
      order,
      summary,
      notification: {
        ...notification,
        linePush: {
          attempted: false,
          delivered: false,
          reason: "建單不推播（已節省額度）",
        },
      },
    },
    { status: 201 },
  );
}