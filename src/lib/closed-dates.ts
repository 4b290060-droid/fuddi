import { prisma } from "@/lib/prisma";

export type ClosedPeriod = "FULL" | "AM" | "PM";

export type ClosedDateDTO = {
  date: string;
  reason: string | null;
  period: ClosedPeriod;
};

export function normalizeClosedPeriod(raw: unknown): ClosedPeriod {
  if (raw === "AM" || raw === "PM" || raw === "FULL") return raw;
  return "FULL";
}

export function isWindowBlockedByPeriod(
  period: ClosedPeriod | null | undefined,
  windowOpen: string,
): boolean {
  if (!period) return false;
  if (period === "FULL") return true;
  const hour = Number(windowOpen.split(":")[0] ?? 0);
  if (period === "AM") return hour < 15;
  if (period === "PM") return hour >= 15;
  return false;
}

export async function getClosedDateMap(dates?: string[]) {
  const rows = await prisma.storeClosedDate.findMany({
    where: dates && dates.length > 0 ? { date: { in: dates } } : undefined,
    orderBy: { date: "asc" },
  });

  const map = new Map<string, ClosedDateDTO>();
  for (const row of rows as Array<{
    date: string;
    reason: string | null;
    period?: string | null;
  }>) {
    map.set(row.date, {
      date: row.date,
      reason: row.reason ?? null,
      period: normalizeClosedPeriod(row.period),
    });
  }
  return map;
}