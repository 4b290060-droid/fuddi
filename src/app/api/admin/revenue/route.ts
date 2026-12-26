import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminAuth } from "@/lib/admin-api-guard";

export const dynamic = "force-dynamic";

function getTaipeiStartOfToday(now: Date): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return new Date(`${year}-${month}-${day}T00:00:00+08:00`);
}

export async function GET(request: Request) {
  const unauthorized = await requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const now = new Date();
    const startOfToday = getTaipeiStartOfToday(now);
    const days30Ago = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const days7Ago = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const orders = await prisma.order.findMany({
      where: {
        OR: [
          { createdAt: { gte: days30Ago } },
          { status: "COMPLETED", updatedAt: { gte: days30Ago } },
        ],
      },
      select: {
        id: true,
        type: true,
        status: true,
        totalAmount: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    const validOrders = orders.filter((o) => o.status === "COMPLETED");
    const todayOrders = validOrders.filter((o) => o.updatedAt >= startOfToday);
    const weekOrders = validOrders.filter((o) => o.updatedAt >= days7Ago);

    const sumAmount = (list: typeof validOrders) =>
      list.reduce((acc, o) => acc + Number(o.totalAmount ?? 0), 0);

    const revenue30d = sumAmount(validOrders);
    const revenue7d = sumAmount(weekOrders);
    const revenueToday = sumAmount(todayOrders);

    const pickupRevenue30d = sumAmount(
      validOrders.filter((o) => o.type === "PICKUP"),
    );
    const deliveryRevenue30d = sumAmount(
      validOrders.filter((o) => o.type === "DELIVERY"),
    );

    const avgOrderValue30d =
      validOrders.length > 0 ? Math.round(revenue30d / validOrders.length) : 0;

    return NextResponse.json(
      {
        revenueToday,
        revenue7d,
        revenue30d,
        orderCountToday: todayOrders.length,
        orderCount7d: weekOrders.length,
        orderCount30d: validOrders.length,
        cancelledCount30d: orders.filter((o) => o.status === "CANCELLED").length,
        pickupRevenue30d,
        deliveryRevenue30d,
        avgOrderValue30d,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[GET /api/admin/revenue]", err);
    return NextResponse.json(
      { error: "伺服器計算營業額失敗。" },
      { status: 500 },
    );
  }
}