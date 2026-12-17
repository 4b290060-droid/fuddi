import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { calculateOrderTotals, DEFAULT_DELIVERY_FEE } from "@/lib/pricing";
import { buildOrderCreatedNotification, formatOrderSummary } from "@/lib/order-summary";
import type { OrderType } from "@prisma/client";

type CreateOrderBody = {
  type?: OrderType;
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  pickupTime?: string;
  note?: string;
  lineUserId?: string;
  // totalAmount intentionally accepted but ignored to prove server-side recalculation
  totalAmount?: number;
  items?: Array<{ menuItemId?: number; quantity?: number }>;
};

function badRequest(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}

export async function POST(request: Request) {
  let body: CreateOrderBody;
  try {
    body = (await request.json()) as CreateOrderBody;
  } catch {
    return badRequest("無效的 JSON 格式。");
  }

  const type = body.type;
  if (type !== "PICKUP" && type !== "DELIVERY") {
    return badRequest("取餐方式必須是 PICKUP 或 DELIVERY。");
  }

  const customerName = body.customerName?.trim();
  const customerPhone = body.customerPhone?.trim();
  const deliveryAddress = body.deliveryAddress?.trim();
  const pickupTime = body.pickupTime?.trim();
  const note = body.note?.trim();
  const lineUserId = body.lineUserId?.trim();

  if (!customerName) return badRequest("請填寫聯絡人姓名。");
  if (!customerPhone) return badRequest("請填寫聯絡電話。");
  if (type === "DELIVERY" && !deliveryAddress) return badRequest("外送訂單請填寫外送地址。");
  if (type === "PICKUP" && !pickupTime) return badRequest("自取訂單請填寫預計取餐時間。");

  // Keep ordering flexible for testing/manual reservation even outside business hours.
  // Frontend shows business-hours reminders, but API does not hard-block by time.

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
    if (!Number.isInteger(item.quantity) || item.quantity <= 0 || item.quantity > 99) {
      return badRequest("餐點數量不正確（1-99）。");
    }
  }

  const menuItemIds = [...new Set(normalizedItems.map((i) => i.menuItemId))];
  const [menuItems, storeConfig] = await Promise.all([
    prisma.menuItem.findMany({
      where: { id: { in: menuItemIds }, isAvailable: true },
      select: { id: true, name: true, price: true },
    }),
    prisma.storeConfig.findUnique({ where: { id: 1 }, select: { deliveryFee: true } }),
  ]);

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

  // Server-side recalculation (do not trust client totals, including body.totalAmount)
  const totals = calculateOrderTotals(
    orderItemsData.map((i) => ({ price: i.price, quantity: i.quantity })),
    type,
    storeConfig?.deliveryFee ?? DEFAULT_DELIVERY_FEE,
  );

  const order = await prisma.order.create({
    data: {
      type,
      status: "PENDING",
      customerName,
      customerPhone,
      deliveryAddress: type === "DELIVERY" ? deliveryAddress : null,
      pickupTime: type === "PICKUP" ? pickupTime : null,
      note: note || null,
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

  return NextResponse.json({ order, summary, notification }, { status: 201 });
}