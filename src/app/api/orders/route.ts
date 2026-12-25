import { NextResponse } from "next/server";
import {
  formatWindowsLabel,
  getPickupSlotsForDate,
  getTaipeiNowParts,
  getTaipeiTodayDateStr,
  getWindowsForDate,
  isClosedDate,
  isValidDateStr,
  parsePickupScheduleInput,
} from "@/lib/business-hours";
import { prisma } from "@/lib/prisma";
import { calculateOrderTotals, normalizeDeliveryFee } from "@/lib/pricing";
import {
  buildOrderCreatedNotification,
  formatOrderSummary,
} from "@/lib/order-summary";

type OrderTypeInput = "PICKUP" | "DELIVERY";

interface OrderItemInput {
  menuItemId: number;
  quantity: number;
}

interface CreateOrderBody {
  type?: OrderTypeInput;
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  deliveryArea?: "BEIGANG" | "OTHER";
  pickupTime?: string;
  note?: string;
  lineUserId?: string;
  website?: string; // honeypot
  items?: OrderItemInput[];
}

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_ORDERS = 3;
const HIGH_RISK_AMOUNT_THRESHOLD = 1500;

function normalizePhone(raw: string): string {
  return raw.replace(/[\s-]/g, "").trim();
}

function isValidTaiwanMobile(phone: string): boolean {
  return /^09\d{8}$/.test(phone);
}

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function badRequest(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: Request) {
  let body: CreateOrderBody;
  try {
    body = (await request.json()) as CreateOrderBody;
  } catch {
    return badRequest("無效的 JSON 格式。");
  }

  // 1. Honeypot 防機器人
  if (typeof body.website === "string" && body.website.trim().length > 0) {
    return badRequest("無法建立訂單。", 400);
  }

  const type = body.type;
  if (type !== "PICKUP" && type !== "DELIVERY") {
    return badRequest("請選擇有效的取餐方式（PICKUP 或 DELIVERY）。");
  }

  const customerName = typeof body.customerName === "string" ? body.customerName.trim() : "";
if (!/^[\u4e00-\u9fff\u3400-\u4dbf·]{2,5}$/.test(customerName)) {
  return NextResponse.json(
    { error: "聯絡人姓名為必填，且須為 2～5 個中文字。" },
    { status: 400 },
  );
}

  const normalizedPhone = normalizePhone(body.customerPhone ?? "");
  if (!isValidTaiwanMobile(normalizedPhone)) {
    return badRequest("請填寫有效的台灣手機號碼（09 開頭共 10 碼）。");
  }

  const deliveryAddress = body.deliveryAddress?.trim() ?? "";
  const pickupTime = body.pickupTime?.trim() ?? "";
  const rawNote = body.note?.trim() ?? "";
  const rawLineUserId = typeof body.lineUserId === "string" ? body.lineUserId.trim() : "";
  const lineUserId = /^U[0-9a-f]{32}$/i.test(rawLineUserId) ? rawLineUserId : null;

  const deliveryArea =
    body.deliveryArea === "BEIGANG" || body.deliveryArea === "OTHER"
      ? body.deliveryArea
      : null;

  if (type === "DELIVERY" && !deliveryArea) {
    return badRequest("請選擇外送地區（北港鎮或北港以外地區）。");
  }

  if (type === "DELIVERY" && !deliveryAddress) {
    return badRequest("外送訂單請填寫送達地址。");
  }
  if (type === "PICKUP" && !pickupTime) {
    return badRequest("自取訂單請填寫預計取餐時間。");
  }
  if (type === "PICKUP") {
    const now = new Date();
    const taipeiNow = getTaipeiNowParts(now);
    const todayStr = getTaipeiTodayDateStr(now);
    const parsed = parsePickupScheduleInput(pickupTime);
    const datePart = parsed.dateStr ?? todayStr;
    const timePart = parsed.timeStr ?? pickupTime;

    if (!isValidDateStr(datePart)) {
      return badRequest("取餐日期格式不正確。");
    }
    if (isClosedDate(datePart)) {
      return badRequest("所選日期為公休日或休假日，無法下單。");
    }

    const windows = getWindowsForDate(datePart);
    if (windows.length === 0) {
      return badRequest("所選日期為休息日，無法下單。");
    }

    if (timePart === "盡快") {
      if (datePart !== todayStr) {
        return badRequest("預訂未來日期請選擇具體取餐時段。");
      }
      const inWindow = windows.some((w) => {
        const [oh, om] = w.open.split(":").map(Number);
        const [ch, cm] = w.close.split(":").map(Number);
        return taipeiNow.minutes >= oh * 60 + om && taipeiNow.minutes < ch * 60 + cm;
      });
      if (!inWindow) {
        return badRequest(`目前為休息時段（${formatWindowsLabel(windows)}），無法選擇盡快取餐。`);
      }
    } else {
      const allowedSlots = getPickupSlotsForDate(datePart, now, 15);
      if (!allowedSlots.includes(timePart)) {
        return badRequest(
          `所選取餐時段不可下單（需符合營業時間 ${formatWindowsLabel(windows)} 與今日 15 分鐘緩衝）。`,
        );
      }
    }
  }
  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    return badRequest("購物車不能為空。");
  }

  const mergedQty = new Map<number, number>();
  for (const row of rawItems) {
    const id = Number(row?.menuItemId);
    const qty = Number(row?.quantity);
    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(qty) || qty <= 0) {
      return badRequest("購物車品項格式不正確。");
    }
    mergedQty.set(id, (mergedQty.get(id) ?? 0) + qty);
  }

  try {
    // 2. 營業狀態守衛
    const store = await prisma.storeConfig.findUnique({
      where: { id: 1 },
    });
    const storeRow = store as
      | (typeof store & {
          orderingMode?: string | null;
          statusNote?: string | null;
        })
      | null;
    const orderingMode = storeRow?.orderingMode ?? "OPEN";
    if (orderingMode !== "OPEN") {
      const label = orderingMode === "PAUSED" ? "暫不接單" : "休息中";
      const reason = storeRow?.statusNote ? `（${storeRow.statusNote}）` : "";
      return badRequest(`目前${label}${reason}，暫時無法建立訂單。`, 409);
    }
    const targetDate = pickupTime?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
if (targetDate) {
  const closed = await prisma.storeClosedDate.findUnique({
    where: { date: targetDate },
  });
  if (closed) {
    return NextResponse.json(
      {
        error: closed.reason
          ? `${targetDate} 為公休日（${closed.reason}），暫停接單。`
          : `${targetDate} 為公休日，暫停接單。`,
      },
      { status: 409 },
    );
  }
}

    // 3. 黑名單檢查
    const blocked = await prisma.blockedPhone.findFirst({
      where: {
        phone: normalizedPhone,
        isActive: true,
      },
      select: { id: true, reason: true },
    });
    if (blocked) {
      return badRequest("此電話目前無法使用線上點餐，請聯繫店家。", 403);
    }

    // 4. 頻率限制（10 分鐘內最多 3 筆）
    const windowStart = new Date(Date.now() - RATE_LIMIT_WINDOW_MS);
    const recentPhoneOrders = await prisma.order.count({
      where: {
        customerPhone: normalizedPhone,
        createdAt: { gte: windowStart },
      },
    });
    if (recentPhoneOrders >= RATE_LIMIT_MAX_ORDERS) {
      return badRequest("下單過於頻繁，請稍後再試。", 429);
    }

    const clientIp = getClientIp(request);
    if (clientIp !== "unknown") {
      const recentIpCount = await prisma.order.count({
        where: {
          createdAt: { gte: windowStart },
          note: { contains: `[IP:${clientIp}]` },
        },
      });
      if (recentIpCount >= RATE_LIMIT_MAX_ORDERS * 2) {
        return badRequest("下單過於頻繁，請稍後再試。", 429);
      }
    }

    // 5. 查詢餐點並驗算金額（不信任前端價格與 totalAmount）
    const itemIds = Array.from(mergedQty.keys());
    const dbItems = await prisma.menuItem.findMany({
      where: { id: { in: itemIds } },
      select: {
        id: true,
        name: true,
        price: true,
        isAvailable: true,
      },
    });

    if (dbItems.length !== itemIds.length) {
      return badRequest("部分餐點不存在，請重新整理菜單。");
    }

    const unavailable = dbItems.filter((i) => !i.isAvailable);
    if (unavailable.length > 0) {
      return badRequest(
        `以下餐點目前已售完：${unavailable.map((i) => i.name).join("、")}`,
      );
    }

    const orderItemsData = dbItems.map((dbItem) => {
      const quantity = mergedQty.get(dbItem.id) ?? 1;
      const subtotal = dbItem.price * quantity;
      return {
        menuItemId: dbItem.id,
        name: dbItem.name,
        price: dbItem.price,
        quantity,
        subtotal,
      };
    });

    const subtotal = orderItemsData.reduce((sum, i) => sum + i.subtotal, 0);

    // 6. 北港鎮內滿 300 免運；北港鎮外不套用 300 門檻，交由老闆確認是否外送
    const isBeigangDelivery =
      type === "DELIVERY" && deliveryArea === "BEIGANG";
    const isOutsideBeigangDelivery =
      type === "DELIVERY" && deliveryArea === "OTHER";

    if (isBeigangDelivery && subtotal < 300) {
      return badRequest(
        `北港鎮外送需滿 NT$300（目前小計 NT$${subtotal}）。`,
      );
    }

    const baseDeliveryFee =
      type === "PICKUP"
        ? 0
        : isBeigangDelivery
          ? 0
          : normalizeDeliveryFee(store?.deliveryFee);

    const totals = calculateOrderTotals(
  orderItemsData.map((i) => ({ price: i.price, quantity: i.quantity })),
  type,
  baseDeliveryFee,
);

    const flags: string[] = [];
    if (isOutsideBeigangDelivery) {
      flags.push("[北港鎮外-待老闆確認外送與運費]");
    }
    if (totals.totalAmount >= HIGH_RISK_AMOUNT_THRESHOLD) {
      flags.push("[大額單提醒]");
    }
    if (clientIp !== "unknown") {
      flags.push(`[IP:${clientIp}]`);
    }

    const finalNote = [flags.join(" "), rawNote].filter(Boolean).join(" ") || null;

    const order = await prisma.order.create({
      data: {
        type,
        status: "PENDING",
        customerName,
        customerPhone: normalizedPhone,
        deliveryAddress: type === "DELIVERY" ? deliveryAddress : null,
        pickupTime: type === "PICKUP" ? pickupTime : null,
        note: finalNote,
        lineUserId,
        subtotal: totals.subtotal,
        deliveryFee: totals.deliveryFee,
        totalAmount: totals.totalAmount,
        items: {
          create: orderItemsData,
        },
      },
      include: {
        items: true,
      },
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


    return NextResponse.json(
      {
        order,
        summary,
        notification,
        needsOwnerDeliveryConfirmation: isOutsideBeigangDelivery,
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("[POST /api/orders]", err);
    return NextResponse.json(
      { error: "建立訂單失敗，請稍後再試。" },
      { status: 500 },
    );
  }
}
function maskCustomerName(name: string): string {
  const chars = Array.from(name.trim());
  if (chars.length <= 1) return chars[0] ?? "";
  if (chars.length === 2) return `${chars[0]}*`;
  return `${chars[0]}${"*".repeat(chars.length - 2)}${chars[chars.length - 1]}`;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawPhone = searchParams.get("phone") ?? "";
  const normalizedPhone = rawPhone.replace(/\D/g, "");
  if (!isValidTaiwanMobile(normalizedPhone)) {
    return badRequest("?????? 10 ????????09 ????");
  }
  try {
    const orders = await prisma.order.findMany({
      where: { customerPhone: normalizedPhone },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        type: true,
        status: true,
        customerName: true,
        pickupTime: true,
        subtotal: true,
        deliveryFee: true,
        createdAt: true,
      },
    });
    return NextResponse.json({
      orders: orders.map((o) => ({
        id: o.id,
        type: o.type,
        status: o.status,
        customerNameMasked: maskCustomerName(o.customerName),
        pickupTime: o.pickupTime,
        total: Number(o.subtotal ?? 0) + Number(o.deliveryFee ?? 0),
        createdAt: o.createdAt,
      })),
    });
  } catch (err) {
    console.error("[GET /api/orders]", err);
    return NextResponse.json({ error: "???????" }, { status: 500 });
  }
}





