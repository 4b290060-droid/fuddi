/**
 * Smoke test for order flow + admin operations (independent API/logic layer).
 * Run with: npx tsx scripts/smoke-test.ts
 *
 * Assumes dev server is running at http://localhost:3000 and DB is seeded.
 */
import fs from "node:fs";

if (!process.env.DATABASE_URL && fs.existsSync(".env")) {
  const env = fs.readFileSync(".env", "utf8");
  for (const line of env.split(/\r?\n/)) {
    const m = line.match(/^([^#=\s]+)\s*=\s*(.*)$/);
    if (m) process.env[m[1].trim()] = m[2].trim().replace(/^"|"$/g, "");
  }
}

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const ADMIN_PASSCODE = process.env.ADMIN_PASSCODE || "admin";

type Json = any;
let adminCookie = "";

function mergeHeaders(init?: RequestInit): HeadersInit {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const extra = init?.headers;
  if (extra instanceof Headers) {
    extra.forEach((v, k) => {
      headers[k] = v;
    });
  } else if (Array.isArray(extra)) {
    for (const [k, v] of extra) headers[k] = v;
  } else if (extra) {
    Object.assign(headers, extra as Record<string, string>);
  }
  if (adminCookie) headers.Cookie = adminCookie;
  return headers;
}

async function req(path: string, init?: RequestInit): Promise<{ status: number; json: Json }> {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: mergeHeaders(init),
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) {
    // Keep only cookie pair for subsequent requests.
    adminCookie = setCookie.split(";")[0];
  }
  const text = await res.text();
  let json: Json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function logOk(name: string) {
  console.log(`PASS: ${name}`);
}

async function loginAsAdmin() {
  const r = await req("/api/admin/login", {
    method: "POST",
    body: JSON.stringify({ passcode: ADMIN_PASSCODE }),
  });
  assert(r.status === 200, `後台登入失敗：${r.status} ${JSON.stringify(r.json)}`);
  assert(adminCookie.includes("foodie_admin_session="), "登入後未取得 admin session cookie");
  logOk("後台登入驗證（smoke test 取得 session cookie）");
}

async function main() {
  // Admin routes should reject unauthenticated requests.
  const unauth = await fetch(`${BASE_URL}/api/admin/menu-items/1`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ isAvailable: true }),
  });
  assert(unauth.status === 401, `未登入存取 admin API 應回 401，實際：${unauth.status}`);
  logOk("未登入者無法呼叫 /api/admin/**（401）");

  await loginAsAdmin();

  const pickupItem = await prisma.menuItem.findFirst({ where: { isAvailable: true, name: "里肌丼飯" } });
  const deliveryItem = await prisma.menuItem.findFirst({ where: { isAvailable: true, name: "胡麻涼麵" } });
  assert(pickupItem, "找不到可用的測試餐點（里肌丼飯）");
  assert(deliveryItem, "找不到可用的測試餐點（胡麻涼麵）");

  const createdOrderIds: number[] = [];

  // 1) PICKUP create order (server must recalc totals and ignore client totalAmount)
  const pickupPayload = {
    type: "PICKUP",
    customerName: "測試自取",
    customerPhone: "0900000001",
    pickupTime: "12:30",
    note: "不要辣",
    lineUserId: "U-test-pickup",
    totalAmount: 1, // should be ignored
    items: [{ menuItemId: pickupItem.id, quantity: 2 }],
  };
  const pickupRes = await req("/api/orders", { method: "POST", body: JSON.stringify(pickupPayload) });
  assert(pickupRes.status === 201, `自取建單失敗：${pickupRes.status} ${JSON.stringify(pickupRes.json)}`);
  const pickupOrder = pickupRes.json.order;
  createdOrderIds.push(pickupOrder.id);
  assert(pickupOrder.subtotal === pickupItem.price * 2, "自取 subtotal 計算錯誤");
  assert(pickupOrder.deliveryFee === 0, "自取 deliveryFee 應為 0");
  assert(pickupOrder.totalAmount === pickupItem.price * 2, "自取 totalAmount 計算錯誤");
  assert(pickupOrder.items[0].price === pickupItem.price, "自取 OrderItem 快照價格錯誤");
  assert(pickupOrder.lineUserId === "U-test-pickup", "自取 lineUserId 遺失");
  logOk("自取建單（server 重算金額、忽略前端 totalAmount）");

  // 2) DELIVERY create order
  const deliveryPayload = {
    type: "DELIVERY",
    customerName: "測試外送",
    customerPhone: "0900000002",
    deliveryAddress: "雲林縣北港鎮測試路 1 號",
    note: "放門口",
    lineUserId: "U-test-delivery",
    totalAmount: 9999, // should be ignored
    items: [{ menuItemId: deliveryItem.id, quantity: 1 }],
  };
  const deliveryRes = await req("/api/orders", { method: "POST", body: JSON.stringify(deliveryPayload) });
  assert(deliveryRes.status === 201, `外送建單失敗：${deliveryRes.status} ${JSON.stringify(deliveryRes.json)}`);
  const deliveryOrder = deliveryRes.json.order;
  createdOrderIds.push(deliveryOrder.id);
  assert(deliveryOrder.subtotal === deliveryItem.price * 1, "外送 subtotal 計算錯誤");
  assert(deliveryOrder.deliveryFee === 60, "外送 deliveryFee 應為 60");
  assert(deliveryOrder.totalAmount === deliveryItem.price * 1 + 60, "外送 totalAmount 計算錯誤");
  assert(deliveryOrder.lineUserId === "U-test-delivery", "外送 lineUserId 遺失");
  logOk("外送建單（server 重算金額與運費、忽略前端 totalAmount）");

  // 3) Invalid status transitions should fail
  const invalidPickup = await req(`/api/admin/orders/${pickupOrder.id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status: "READY" }),
  });
  assert(invalidPickup.status === 400, "非法狀態流轉應回傳 400（PICKUP PENDING -> READY）");

  const invalidDelivery = await req(`/api/admin/orders/${deliveryOrder.id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status: "READY" }),
  });
  assert(invalidDelivery.status === 400, "非法狀態流轉應回傳 400（DELIVERY 不可進 READY）");
  logOk("後台非法狀態流轉驗證（後端拒絕跳躍/不合法流轉）");

  // 4) Valid pickup transitions PENDING -> PREPARING -> READY -> COMPLETED
  for (const status of ["PREPARING", "READY", "COMPLETED"] as const) {
    const r = await req(`/api/admin/orders/${pickupOrder.id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    assert(r.status === 200, `自取狀態更新失敗（${status}）：${r.status} ${JSON.stringify(r.json)}`);
    assert(r.json.order.status === status, `自取狀態更新結果不符（${status}）`);
  }
  const pickupAfter = await prisma.order.findUnique({ where: { id: pickupOrder.id } });
  assert(pickupAfter?.status === "COMPLETED", "自取最終狀態 DB 不正確");
  assert(pickupAfter?.lineUserId === "U-test-pickup", "自取 lineUserId 在狀態更新後遺失");
  logOk("自取合法狀態流轉（PENDING->PREPARING->READY->COMPLETED，lineUserId 保留）");

  // 5) Valid delivery transitions PENDING -> PREPARING -> OUT_FOR_DELIVERY -> COMPLETED
  for (const status of ["PREPARING", "OUT_FOR_DELIVERY", "COMPLETED"] as const) {
    const r = await req(`/api/admin/orders/${deliveryOrder.id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    assert(r.status === 200, `外送狀態更新失敗（${status}）：${r.status} ${JSON.stringify(r.json)}`);
    assert(r.json.order.status === status, `外送狀態更新結果不符（${status}）`);
  }
  const deliveryAfter = await prisma.order.findUnique({ where: { id: deliveryOrder.id } });
  assert(deliveryAfter?.status === "COMPLETED", "外送最終狀態 DB 不正確");
  assert(deliveryAfter?.lineUserId === "U-test-delivery", "外送 lineUserId 在狀態更新後遺失");
  logOk("外送合法狀態流轉（PENDING->PREPARING->OUT_FOR_DELIVERY->COMPLETED，lineUserId 保留）");

  // 6) Terminal state cannot be changed
  const afterCompleted = await req(`/api/admin/orders/${pickupOrder.id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status: "PREPARING" }),
  });
  assert(afterCompleted.status === 400, "已完成訂單不應允許再變更狀態");
  logOk("終止狀態保護（COMPLETED 不可再流轉）");

  // 7) Menu price update + availability toggle (verify DB + API query effect), then restore
  const targetMenu = await prisma.menuItem.findFirst({ where: { name: "乾麵" } });
  assert(targetMenu, "找不到測試餐點（乾麵）");
  const originalPrice = targetMenu.price;
  const originalAvailable = targetMenu.isAvailable;
  const newPrice = originalPrice + 5;

  try {
    const priceRes = await req(`/api/admin/menu-items/${targetMenu.id}`, {
      method: "PATCH",
      body: JSON.stringify({ price: newPrice }),
    });
    assert(priceRes.status === 200, `價格更新失敗：${priceRes.status} ${JSON.stringify(priceRes.json)}`);
    assert(priceRes.json.item.price === newPrice, "價格更新回傳值不正確");
    const dbAfterPrice = await prisma.menuItem.findUnique({ where: { id: targetMenu.id } });
    assert(dbAfterPrice?.price === newPrice, "價格更新後 DB 值不正確");

    const offRes = await req(`/api/admin/menu-items/${targetMenu.id}`, {
      method: "PATCH",
      body: JSON.stringify({ isAvailable: false }),
    });
    assert(offRes.status === 200, `下架失敗：${offRes.status} ${JSON.stringify(offRes.json)}`);
    assert(offRes.json.item.isAvailable === false, "下架回傳值不正確");
    const dbAfterOff = await prisma.menuItem.findUnique({ where: { id: targetMenu.id } });
    assert(dbAfterOff?.isAvailable === false, "下架後 DB 值不正確");

    // Unavailable item should be rejected by order API
    const blockedOrder = await req("/api/orders", {
      method: "POST",
      body: JSON.stringify({
        type: "PICKUP",
        customerName: "下架測試",
        customerPhone: "0900000003",
        pickupTime: "13:00",
        items: [{ menuItemId: targetMenu.id, quantity: 1 }],
      }),
    });
    assert(blockedOrder.status === 400, "下架商品仍可下單（預期應失敗）");
    logOk("餐點價格/上下架更新（API+DB 驗證）且下架商品不可下單");
  } finally {
    // restore menu item
    await prisma.menuItem.update({
      where: { id: targetMenu.id },
      data: { price: originalPrice, isAvailable: originalAvailable },
    });
  }

  // Cleanup smoke test orders (keep DB clean)
  await prisma.orderItem.deleteMany({ where: { orderId: { in: createdOrderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });

  console.log(`\nAll smoke tests passed. (cleaned ${createdOrderIds.length} test orders)`);
}

main()
  .catch((e) => {
    console.error("SMOKE TEST FAILED:");
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });