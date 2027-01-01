export function isMenuItemCurrentlyAvailable(
  item: { isAvailable: boolean; unavailableUntil?: Date | string | null },
  now: Date = new Date()
): boolean {
  if (item.isAvailable) return true;
  if (!item.unavailableUntil) return false;
  const until =
    item.unavailableUntil instanceof Date
      ? item.unavailableUntil
      : new Date(item.unavailableUntil);
  return Number.isFinite(until.getTime()) && until.getTime() <= now.getTime();
}

/** 計算台北時間（UTC+8）隔天 00:00 的 UTC Date */
export function getNextTaipeiMidnight(now: Date = new Date()): Date {
  const taipeiOffsetMs = 8 * 60 * 60 * 1000;
  const taipeiNow = new Date(now.getTime() + taipeiOffsetMs);
  taipeiNow.setUTCHours(24, 0, 0, 0);
  return new Date(taipeiNow.getTime() - taipeiOffsetMs);
}