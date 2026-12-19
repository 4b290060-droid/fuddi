import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminAuth } from "@/lib/admin-api-guard";
import { notifyOrderViaLine } from "@/lib/line-push";

type DeliveryDecision = "APPROVE_FREE" | "REJECT_MIN_NOT_MET";

const PENDING_TAG = "[北港鎮外-待老闆確認外送與運費]";

function badRequest(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const unauthorized = await requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  const { id: rawId } = await context.params;
  const orderId = Number(rawId);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return badRequest("訂單 ID 不正確。");
  }

  let body: { decision?: DeliveryDecision };
  try {
    body = (await request.json()) as { decision?: DeliveryDecision };
  } catch {
    return badRequest("無效的 JSON 格式。");
  }

  const decision = body.decision;
  if (decision !== "APPROVE_FREE" && decision !== "REJECT_MIN_NOT_MET") {
    return badRequest("decision 必須是 APPROVE_FREE 或 REJECT_MIN_NOT_MET。");
  }

  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!order) {
      return badRequest("找不到該筆訂單。", 404);
    }

    const baseNote = (order.note ?? "").replace(PENDING_TAG, "").trim();

    if (decision === "APPROVE_FREE") {
      const nextNote = ["[老闆已確認：可外送免運費]", baseNote]
        .filter(Boolean)
        .join(" ");

      const updated = await prisma.order.update({
        where: { id: orderId },
        data: {
          deliveryFee: 0,
          totalAmount: order.subtotal,
          note: nextNote,
        },
        include: { items: true },
      });

      await notifyOrderViaLine({
        customerLineUserId: updated.lineUserId,
        text: `【富地食堂】訂單 #${updated.id} 已由店家確認：可外送且免外送費（總計 NT$${updated.totalAmount}），我們將為您安排備餐！`,
      });

      return NextResponse.json({ order: updated });
    }

    const nextNote = ["[未達外送標準-已取消]", baseNote]
      .filter(Boolean)
      .join(" ");

    const updated = await prisma.order.update({
      where: { id: orderId },
      data: {
        status: "CANCELLED",
        note: nextNote,
      },
      include: { items: true },
    });

    await notifyOrderViaLine({
      customerLineUserId: updated.lineUserId,
      text: `【富地食堂】很抱歉，訂單 #${updated.id} 因送達地址位於北港鎮外且金額未達外送標準，已為您取消訂單。如需協助請直接來電聯繫。`,
    });

    return NextResponse.json({ order: updated });
  } catch (err) {
    console.error("[PATCH /api/admin/orders/[id]/delivery-confirm]", err);
    return NextResponse.json(
      { error: "更新外送確認狀態失敗。" },
      { status: 500 },
    );
  }
}