import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const ADMIN_PASSCODE = process.env.ADMIN_PASSCODE || "admin";
const DELIVERY_MIN_SUBTOTAL = 300;

let adminCookie = "";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function logOk(message: string) {
  console.log(`PASS: ${message}`);
}

async function req(
  path: string,
  init: RequestInit & { useAdminCookie?: boolean } = {},
) {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (init.useAdminCookie && adminCookie) {
    headers.set("Cookie", adminCookie);
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers,
  });

  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }

  return { status: res.status, json: json as Record<string, any>, headers: res.headers };
}

async function loginAsAdmin() {
  const res = await req("/api/admin/login", {
    method: "POST",
    body: JSON.stringify({ passcode: ADMIN_PASSCODE }),
  });
  assert(
    res.status === 200,
    `後台登入失敗：${res.status} ${JSON.stringify(res.json)}`,
  );

  const setCookie = res.headers.get("set-cookie");
  assert(setCookie, "登入成功但未收到 Set-Cookie");
  adminCookie = setCookie.split(";")[0];
  logOk("後台登入驗證（smoke test 取得 session cookie）");
}

async function main() {
  const unauth = await req("/api/admin/orders");
  assert(
    unauth.status === 401,
    `未登入存取 admin API 應回 401，實際：${unauth.status}`,
  );
  logOk("未登入者無法呼叫 /api/admin/**（401）");

  await loginAsAdmin();

  const pickupItem = await prisma.menuItem.findFirst({
    where: { isAvailable: true, name: "里肌丼飯" },
  });
  const deliveryItem = await prisma.menuItem.findFirst({
    where: { isAvailable: true, name: "胡麻涼麵" },
  });
  assert(pickupItem, "找不到可用的測試餐點（里肌丼飯）");
  assert(deliveryItem, "找不到可用的測試餐點（胡麻涼麵）");

  const createdOrderIds: number[] = [];
  const originalDeliveryItemPrice = deliveryItem.price;
  const originalDeliveryItemAvailable = deliveryItem.isAvailable;

  try {
    // 1) PICKUP create order
    const pickupPayload = {
      type: "PICKUP",
      customerName: "測試自取",
      customerPhone: "0900000001",
      pickupTime: "12:30",
      note: "不要辣",
      lineUserId: "U-test-pickup",
      totalAmount: 1,
      items: [{ menuItemId: pickupItem.id, quantity: 2 }],
    };
    const pickupRes = await req("/api/orders", {
      method: "POST",
      body: JSON.stringify(pickupPayload),
    });
    assert(
      pickupRes.status === 201,
      `自取建單失敗：${pickupRes.status} ${JSON.stringify(pickupRes.json)}`,
    );
    const pickupOrder = pickupRes.json.order;
    createdOrderIds.push(pickupOrder.id);
    assert(pickupOrder.subtotal === pickupItem.price * 2, "自取 subtotal 計算錯誤");
    assert(pickupOrder.deliveryFee === 0, "自取 deliveryFee 應為 0");
    assert(pickupOrder.totalAmount === pickupItem.price * 2, "自取 totalAmount 計算錯誤");
    assert(pickupOrder.items[0].price === pickupItem.price, "自取 OrderItem 快照價格錯誤");
    assert(pickupOrder.lineUserId === "U-test-pickup", "自取 lineUserId 遺失");
    logOk("自取建單（server 重算金額、忽略前端 totalAmount）");

    // 2) DELIVERY create order (subtotal >= 300 for Beigang free delivery)
    const deliveryQty = Math.max(1, Math.ceil(DELIVERY_MIN_SUBTOTAL / deliveryItem.price));
    const deliveryPayload = {
      type: "DELIVERY",
      customerName: "測試外送",
      customerPhone: "0900000002",
      deliveryAddress: "雲林縣北港鎮測試路 1 號",
      note: "放門口",
      lineUserId: "U-test-delivery",
      totalAmount: 9999,
      items: [{ menuItemId: deliveryItem.id, quantity: deliveryQty }],
    };
    const deliveryRes = await req("/api/orders", {
      method: "POST",
      body: JSON.stringify(deliveryPayload),
    });
    assert(
      deliveryRes.status === 201,
      `外送建單失敗：${deliveryRes.status} ${JSON.stringify(deliveryRes.json)}`,
    );
    const deliveryOrder = deliveryRes.json.order;
    createdOrderIds.push(deliveryOrder.id);
    const expectedDeliverySubtotal = deliveryItem.price * deliveryQty;
    assert(deliveryOrder.subtotal === expectedDeliverySubtotal, "外送 subtotal 計算錯誤");
    assert(deliveryOrder.deliveryFee === 0, "北港外送滿 300 免運，deliveryFee 應為 0");
    assert(deliveryOrder.totalAmount === expectedDeliverySubtotal, "外送 totalAmount 計算錯誤");
    assert(deliveryOrder.lineUserId === "U-test-delivery", "外送 lineUserId 遺失");
    logOk("外送建單（server 重算金額與運費、忽略前端 totalAmount）");

    // 3) Invalid status transition
    const invalidPickup = await req(`/api/admin/orders/${pickupOrder.id}/status`, {
      method: "PATCH",
      useAdminCookie: true,
      body: JSON.stringify({ status: "READY" }),
    });
    assert(invalidPickup.status === 400, `非法狀態流轉應回 400，實際：${invalidPickup.status}`);
    logOk("後台非法狀態流轉驗證");

    // 4) Valid PICKUP transitions
    for (const nextStatus of ["PREPARING", "READY", "COMPLETED"] as const) {
      const res = await req(`/api/admin/orders/${pickupOrder.id}/status`, {
        method: "PATCH",
        useAdminCookie: true,
        body: JSON.stringify({ status: nextStatus }),
      });
      assert(res.status === 200, `自取狀態更新 ${nextStatus} 失敗：${res.status}`);
      assert(res.json.order.lineUserId === "U-test-pickup", "自取狀態更新後 lineUserId 遺失");
    }
    logOk("自取合法狀態流轉（PENDING->PREPARING->READY->COMPLETED，lineUserId 保留）");

    // 5) Valid DELIVERY transitions
    for (const nextStatus of ["PREPARING", "OUT_FOR_DELIVERY", "COMPLETED"] as const) {
      const res = await req(`/api/admin/orders/${deliveryOrder.id}/status`, {
        method: "PATCH",
        useAdminCookie: true,
        body: JSON.stringify({ status: nextStatus }),
      });
      assert(res.status === 200, `外送狀態更新 ${nextStatus} 失敗：${res.status}`);
      assert(res.json.order.lineUserId === "U-test-delivery", "外送狀態更新後 lineUserId 遺失");
    }
    logOk("外送合法狀態流轉（PENDING->PREPARING->OUT_FOR_DELIVERY->COMPLETED，lineUserId 保留）");

    // 6) Terminal status protection
    const afterCompleted = await req(`/api/admin/orders/${pickupOrder.id}/status`, {
      method: "PATCH",
      useAdminCookie: true,
      body: JSON.stringify({ status: "PREPARING" }),
    });
    assert(afterCompleted.status === 400, `COMPLETED 後不應允許再流轉，實際：${afterCompleted.status}`);
    logOk("終止狀態保護（COMPLETED 不可再流轉）");

    // 7) Menu item availability toggle & order guard
    const disableRes = await req(`/api/admin/menu-items/${deliveryItem.id}`, {
      method: "PATCH",
      useAdminCookie: true,
      body: JSON.stringify({ isAvailable: false }),
    });
    assert(disableRes.status === 200, `下架餐點失敗：${disableRes.status}`);

    const disabledOrderRes = await req("/api/orders", {
      method: "POST",
      body: JSON.stringify({
        type: "PICKUP",
        customerName: "測試下架品項",
        customerPhone: "0900000003",
        pickupTime: "13:00",
        items: [{ menuItemId: deliveryItem.id, quantity: 1 }],
      }),
    });
    assert(disabledOrderRes.status === 400, `下架餐點不應可下單，實際：${disabledOrderRes.status}`);
    logOk("餐點上下架更新（API+DB 驗證）且下架商品不可下單");
  } finally {
    await prisma.menuItem.update({
      where: { id: deliveryItem.id },
      data: {
        price: originalDeliveryItemPrice,
        isAvailable: originalDeliveryItemAvailable,
      },
    });

    if (createdOrderIds.length > 0) {
      await prisma.orderItem.deleteMany({
        where: { orderId: { in: createdOrderIds } },
      });
      await prisma.order.deleteMany({
        where: { id: { in: createdOrderIds } },
      });
    }
  }

  console.log(`All smoke tests passed. (cleaned ${createdOrderIds.length} test orders)`);
}

main()
  .catch((err) => {
    console.error("SMOKE TEST FAILED:");
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
