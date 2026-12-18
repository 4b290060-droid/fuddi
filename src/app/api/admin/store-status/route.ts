import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminAuth } from "@/lib/admin-api-guard";

const ALLOWED_MODES = new Set(["OPEN", "PAUSED", "CLOSED"]);

type StoreStatusFields = {
  orderingMode?: string;
  statusNote?: string | null;
};

export async function GET(request: Request) {
  const authError = requireAdminAuth(request);
  if (authError) return authError;

  const store = await prisma.storeConfig.findUnique({
    where: { id: 1 },
  });

  const storeWithStatus = store as (typeof store & StoreStatusFields) | null;

  return NextResponse.json({
    orderingMode: storeWithStatus?.orderingMode ?? "OPEN",
    statusNote: storeWithStatus?.statusNote ?? null,
  });
}

export async function PATCH(request: Request) {
  const authError = requireAdminAuth(request);
  if (authError) return authError;

  let body: { orderingMode?: string; statusNote?: string | null };
  try {
    body = (await request.json()) as {
      orderingMode?: string;
      statusNote?: string | null;
    };
  } catch {
    return NextResponse.json({ error: "無效的 JSON 格式。" }, { status: 400 });
  }

  const orderingMode = body.orderingMode?.trim();
  if (!orderingMode || !ALLOWED_MODES.has(orderingMode)) {
    return NextResponse.json(
      { error: "orderingMode 必須是 OPEN、PAUSED 或 CLOSED。" },
      { status: 400 },
    );
  }

  const statusNote =
    typeof body.statusNote === "string" ? body.statusNote.trim() || null : null;

  const updated = await prisma.storeConfig.update({
    where: { id: 1 },
    data: {
      orderingMode,
      statusNote,
    } as never,
  });

  const updatedWithStatus = updated as typeof updated & StoreStatusFields;

  return NextResponse.json({
    store: {
      orderingMode: updatedWithStatus.orderingMode ?? orderingMode,
      statusNote: updatedWithStatus.statusNote ?? statusNote,
    },
  });
}