import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminAuth } from "@/lib/admin-api-guard";

export async function GET(request: Request) {
  const unauthorized = await requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
    );
    const days30Ago = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const days7Ago = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const orders = await prisma.order.findMany({
      where: {
        createdAt: { gte: days30Ago },
      },
      select: {
        id: true,
        type: true,
        status: true,
        totalAmount: true,
        createdAt: true,
      },
    });

    const validOrders = orders.filter((o) => o.status === "COMPLETED");
    const todayOrders = validOrders.filter((o) => o.createdAt >= startOfToday);
    const weekOrders = validOrders.filter((o) => o.createdAt >= days7Ago);

    const sumAmount = (list: typeof validOrders) =>
      list.reduce((acc, o) => acc + o.totalAmount, 0);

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

    return NextResponse.json({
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
    });
  } catch (err) {
    console.error("[GET /api/admin/revenue]", err);
    return NextResponse.json(
      { error: "伺服器計算營業額失敗。" },
      { status: 500 },
    );
  }
}