Set-Location C:\Users\User\online-ordering
@'
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminAuth } from "@/lib/admin-api-guard";

const RETENTION_DAYS = 30;

function getCutoffDate() {
  return new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
}

export async function GET(request: Request) {
  const unauthorized = await requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const cutoff = getCutoffDate();
    const [candidate30dCount, candidateHistoryCount] = await Promise.all([
      prisma.order.count({
        where: {
          createdAt: { lt: cutoff },
          status: { in: ["COMPLETED", "CANCELLED"] },
        },
      }),
      prisma.order.count({
        where: {
          status: { in: ["COMPLETED", "CANCELLED"] },
        },
      }),
    ]);

    return NextResponse.json({
      retentionDays: RETENTION_DAYS,
      cutoff: cutoff.toISOString(),
      candidateCount: candidate30dCount,
      candidate30dCount,
      candidateHistoryCount,
    });
  } catch (err) {
    console.error("[GET /api/admin/orders/cleanup]", err);
    return NextResponse.json(
      { error: "查詢可清理舊訂單失敗。" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const unauthorized = await requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  let mode: "30d" | "all_history" = "30d";
  try {
    const raw = (await request.json()) as { mode?: string };
    if (raw?.mode === "all_history") mode = "all_history";
  } catch {
    // 沒帶 body 時維持預設 "30d"
  }

  try {
    const cutoff = getCutoffDate();
    const where =
      mode === "all_history"
        ? { status: { in: ["COMPLETED", "CANCELLED"] } }
        : {
            createdAt: { lt: cutoff },
            status: { in: ["COMPLETED", "CANCELLED"] },
          };

    const targetOrders = await prisma.order.findMany({
      where,
      select: { id: true },
    });

    const targetIds = targetOrders.map((o) => o.id);
    if (targetIds.length === 0) {
      return NextResponse.json({
        mode,
        retentionDays: RETENTION_DAYS,
        cutoff: cutoff.toISOString(),
        deletedOrders: 0,
        deletedCount: 0,
        deletedItems: 0,
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const deletedItems = await tx.orderItem.deleteMany({
        where: { orderId: { in: targetIds } },
      });
      const deletedOrders = await tx.order.deleteMany({
        where: { id: { in: targetIds } },
      });
      return {
        deletedOrders: deletedOrders.count,
        deletedItems: deletedItems.count,
      };
    });

    return NextResponse.json({
      mode,
      retentionDays: RETENTION_DAYS,
      cutoff: cutoff.toISOString(),
      deletedCount: result.deletedOrders,
      ...result,
    });
  } catch (err) {
    console.error("[POST /api/admin/orders/cleanup]", err);
    return NextResponse.json(
      { error: "清理歷史訂單失敗。" },
      { status: 500 },
    );
  }
}
'@ | Set-Content -Path .\src\app\api\admin\orders\cleanup\route.ts -Encoding UTF8