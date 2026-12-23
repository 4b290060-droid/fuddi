export type BusinessWindow = {
  dayOfWeek: number; // 0=Sun ... 6=Sat
  open: string; // HH:mm
  close: string; // HH:mm
  label: string;
};

export type BusinessDateOption = {
  value: string; // YYYY-MM-DD
  label: string;
  dayOfWeek: number;
  isToday: boolean;
  isClosed: boolean;
  closedReason?: string;
};

export type PickupScheduleValidation =
  | { ok: true; dateStr: string; timeStr: string; normalizedPickupTime: string }
  | { ok: false; reason: string };

export type BusinessHoursStatus = {
  isOpen: boolean;
  label: "營業中" | "休息中";
  message: string;
  todayWindows: string[];
  nextOpenText: string | null;
};

export const STORE_TIME_ZONE = "Asia/Taipei";
export const ORDER_LEAD_MINUTES = 15;
export const RESERVATION_DAYS_AHEAD = 14;

/**
 * 富地食堂營業時間規則（集中調整）
 * 每天 10:00–14:00 / 16:30–19:00（三、六晚上休息）
 */
export const FOODIE_BUSINESS_WINDOWS: BusinessWindow[] = [
  { dayOfWeek: 0, open: "10:00", close: "14:00", label: "10:00–14:00" },
  { dayOfWeek: 0, open: "16:30", close: "19:00", label: "16:30–19:00" },
  { dayOfWeek: 1, open: "10:00", close: "14:00", label: "10:00–14:00" },
  { dayOfWeek: 1, open: "16:30", close: "19:00", label: "16:30–19:00" },
  { dayOfWeek: 2, open: "10:00", close: "14:00", label: "10:00–14:00" },
  { dayOfWeek: 2, open: "16:30", close: "19:00", label: "16:30–19:00" },
  { dayOfWeek: 3, open: "10:00", close: "14:00", label: "10:00–14:00" }, // 週三晚上休息
  { dayOfWeek: 4, open: "10:00", close: "14:00", label: "10:00–14:00" },
  { dayOfWeek: 4, open: "16:30", close: "19:00", label: "16:30–19:00" },
  { dayOfWeek: 5, open: "10:00", close: "14:00", label: "10:00–14:00" },
  { dayOfWeek: 5, open: "16:30", close: "19:00", label: "16:30–19:00" },
  { dayOfWeek: 6, open: "10:00", close: "14:00", label: "10:00–14:00" }, // 週六晚上休息
];

// 公休日／休假日清單（YYYY-MM-DD，Asia/Taipei）
export const CLOSED_DATES: string[] = [
  // "2026-01-01",
];

const DAY_LABELS = ["週日", "週一", "週二", "週三", "週四", "週五", "週六"];

function parseHHmm(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

function formatMinutes(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function isValidDateStr(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function getTaipeiNowParts(now: Date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: STORE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "short",
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  const year = Number(get("year"));
  const month = Number(get("month"));
  const day = Number(get("day"));
  const hour = Number(get("hour")) % 24;
  const minute = Number(get("minute"));
  const second = Number(get("second"));
  const dateStr = `${get("year")}-${get("month")}-${get("day")}`;

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dateStr,
    dayOfWeek: weekdayMap[get("weekday")] ?? getDayOfWeekFromDateStr(dateStr),
    minutes: hour * 60 + minute,
  };
}

export function getTaipeiTodayDateStr(now: Date = new Date()): string {
  return getTaipeiNowParts(now).dateStr;
}

export function compareDateStr(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function getDayOfWeekFromDateStr(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function formatDateLabel(dateStr: string, todayStr: string): string {
  const [, m, d] = dateStr.split("-");
  const mmdd = `${m}/${d}`;
  if (dateStr === todayStr) return `今天（${mmdd}）`;
  if (dateStr === addDaysToDateStr(todayStr, 1)) return `明天（${mmdd}）`;
  const day = DAY_LABELS[getDayOfWeekFromDateStr(dateStr)] ?? "";
  return `${mmdd} ${day}`;
}

export function getWindowsForDay(dayOfWeek: number): BusinessWindow[] {
  return FOODIE_BUSINESS_WINDOWS.filter((w) => w.dayOfWeek === dayOfWeek).sort(
    (a, b) => parseHHmm(a.open) - parseHHmm(b.open),
  );
}

export function getClosedReason(dateStr: string): string | null {
  if (!isValidDateStr(dateStr)) return "日期格式不正確。";
  if (CLOSED_DATES.includes(dateStr)) return "當日為公休日／店休日，暫不接單。";
  const day = getDayOfWeekFromDateStr(dateStr);
  const windows = getWindowsForDay(day);
  if (windows.length === 0) return "當日為公休日，暫不接單。";
  return null;
}

export function isClosedDate(dateStr: string): boolean {
  return getClosedReason(dateStr) !== null;
}

export function getWindowsForDate(dateStr: string): BusinessWindow[] {
  if (!isValidDateStr(dateStr) || CLOSED_DATES.includes(dateStr)) return [];
  return getWindowsForDay(getDayOfWeekFromDateStr(dateStr));
}

export function formatWindowsLabel(windows: BusinessWindow[]): string {
  if (windows.length === 0) return "休息";
  return windows.map((w) => w.label).join(" / ");
}

export function getBusinessDateOptions(
  now: Date = new Date(),
  daysAhead = RESERVATION_DAYS_AHEAD,
): BusinessDateOption[] {
  const todayStr = getTaipeiTodayDateStr(now);
  const out: BusinessDateOption[] = [];
  for (let i = 0; i < daysAhead; i++) {
    const value = addDaysToDateStr(todayStr, i);
    const dayOfWeek = getDayOfWeekFromDateStr(value);
    const closedReason = getClosedReason(value) ?? undefined;
    out.push({
      value,
      label: formatDateLabel(value, todayStr),
      dayOfWeek,
      isToday: value === todayStr,
      isClosed: Boolean(closedReason),
      closedReason,
    });
  }
  return out;
}

export function getPickupSlotsForDate(
  dateStr: string,
  now: Date = new Date(),
  intervalMinutes = 15,
): string[] {
  if (!isValidDateStr(dateStr)) return [];
  if (isClosedDate(dateStr)) return [];

  const windows = getWindowsForDate(dateStr);
  if (windows.length === 0) return [];

  const taipeiNow = getTaipeiNowParts(now);
  const minAllowedMins = dateStr === taipeiNow.dateStr
    ? Math.ceil((taipeiNow.minutes + ORDER_LEAD_MINUTES) / intervalMinutes) * intervalMinutes
    : 0;

  const out: string[] = [];
  for (const w of windows) {
    const start = parseHHmm(w.open);
    const end = parseHHmm(w.close);
    // 最晚可選時間為該時段結束前（含）? 以 15 分鐘間隔，取到 close
    for (let m = start; m <= end; m += intervalMinutes) {
      if (dateStr === taipeiNow.dateStr && m < minAllowedMins) continue;
      if (dateStr < taipeiNow.dateStr) continue;
      out.push(formatMinutes(m));
    }
  }
  return out;
}

export function parsePickupScheduleInput(raw: string): { dateStr?: string; timeStr?: string } {
  const value = raw.trim();
  if (!value) return {};

  // YYYY-MM-DD HH:mm
  const m1 = value.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})$/);
  if (m1) return { dateStr: m1[1], timeStr: m1[2] };

  // YYYY-MM-DDTHH:mm
  const m2 = value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/);
  if (m2) return { dateStr: m2[1], timeStr: m2[2] };

  // HH:mm (legacy: assume today Taipei)
  const m3 = value.match(/^(\d{2}:\d{2})$/);
  if (m3) return { timeStr: m3[1] };

  return {};
}

export function validatePickupSchedule(input: {
  dateStr?: string | null;
  timeStr?: string | null;
  pickupTime?: string | null;
  now?: Date;
}): PickupScheduleValidation {
  const now = input.now ?? new Date();
  const taipeiNow = getTaipeiNowParts(now);
  const todayStr = taipeiNow.dateStr;

  let dateStr = (input.dateStr ?? "").trim();
  let timeStr = (input.timeStr ?? "").trim();

  // Backward-compatible parsing from pickupTime
  if ((!dateStr || !timeStr) && input.pickupTime) {
    const parsed = parsePickupScheduleInput(input.pickupTime);
    if (!dateStr && parsed.dateStr) dateStr = parsed.dateStr;
    if (!timeStr && parsed.timeStr) timeStr = parsed.timeStr;
  }

  if (!dateStr) dateStr = todayStr;

  if (!isValidDateStr(dateStr)) {
    return { ok: false, reason: "取餐日期格式不正確，請重新選擇。" };
  }

  const closedReason = getClosedReason(dateStr);
  if (closedReason) {
    return { ok: false, reason: closedReason };
  }

  if (!timeStr) {
    return { ok: false, reason: "請選擇取餐時段。" };
  }

  if (!/^\d{2}:\d{2}$/.test(timeStr)) {
    return { ok: false, reason: "取餐時間格式不正確，請重新選擇。" };
  }

  const [hh, mm] = timeStr.split(":").map(Number);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return { ok: false, reason: "取餐時間格式不正確，請重新選擇。" };
  }

  // 不接受過去日期
  if (compareDateStr(dateStr, todayStr) < 0) {
    return { ok: false, reason: "無法預訂過去日期，請重新選擇。" };
  }

  // 限制可預訂範圍（避免過遠/異常日期）
  const maxDate = addDaysToDateStr(todayStr, RESERVATION_DAYS_AHEAD - 1);
  if (compareDateStr(dateStr, maxDate) > 0) {
    return { ok: false, reason: `目前僅開放 ${RESERVATION_DAYS_AHEAD} 天內預訂，請改選其他日期。` };
  }

  const windows = getWindowsForDate(dateStr);
  const mins = parseHHmm(timeStr);
  const inWindow = windows.some((w) => mins >= parseHHmm(w.open) && mins <= parseHHmm(w.close));
  if (!inWindow) {
    const day = getDayOfWeekFromDateStr(dateStr);
    const isWedOrSat = day === 3 || day === 6;
    const hint = formatWindowsLabel(windows);
    return {
      ok: false,
      reason: isWedOrSat
        ? `所選時段不在營業時間（${hint}；週三、週六晚上休息），請改選可取餐時段。`
        : `所選時段不在營業時間（${hint}），請改選可取餐時段。`,
    };
  }

  if (dateStr === todayStr) {
    const minAllowed = taipeiNow.minutes + ORDER_LEAD_MINUTES;
    if (mins < minAllowed) {
      return {
        ok: false,
        reason: `今天／即時接單需預留 ${ORDER_LEAD_MINUTES} 分鐘備料時間，請改選 ${formatMinutes(Math.ceil(minAllowed / 15) * 15)} 之後的時段。`,
      };
    }
  }

  return {
    ok: true,
    dateStr,
    timeStr,
    normalizedPickupTime: `${dateStr} ${timeStr}`,
  };
}

export function getPickupScheduleUnavailableReason(input: {
  dateStr?: string | null;
  timeStr?: string | null;
  now?: Date;
}): string | null {
  const result = validatePickupSchedule(input);
  return result.ok ? null : result.reason;
}

export function getBusinessHoursStatus(now: Date = new Date()): BusinessHoursStatus {
  const { dayOfWeek: day, minutes, dateStr } = getTaipeiNowParts(now);
  const todayWindows = isClosedDate(dateStr) ? [] : getWindowsForDay(day);

  const activeWindow = todayWindows.find((w) => {
    const open = parseHHmm(w.open);
    const close = parseHHmm(w.close);
    return minutes >= open && minutes < close;
  });

  if (activeWindow) {
    return {
      isOpen: true,
      label: "營業中",
      message: `目前營業中（${activeWindow.label}）。`,
      todayWindows: todayWindows.map((w) => w.label),
      nextOpenText: null,
    };
  }

  const nextToday = todayWindows.find((w) => parseHHmm(w.open) > minutes);
  if (nextToday) {
    return {
      isOpen: false,
      label: "休息中",
      message: `目前非營業時段，今日下一個時段 ${nextToday.open} 開始。`,
      todayWindows: todayWindows.map((w) => w.label),
      nextOpenText: `今日 ${nextToday.open}`,
    };
  }

  for (let offset = 1; offset <= 14; offset++) {
    const nextDateStr = addDaysToDateStr(dateStr, offset);
    if (isClosedDate(nextDateStr)) continue;
    const windows = getWindowsForDate(nextDateStr);
    if (windows.length > 0) {
      const first = windows[0];
      const prefix = offset === 1 ? "明天" : formatDateLabel(nextDateStr, dateStr);
      return {
        isOpen: false,
        label: "休息中",
        message: `目前非營業時段，${prefix} ${first.open} 開始營業。`,
        todayWindows: todayWindows.map((w) => w.label),
        nextOpenText: `${prefix} ${first.open}`,
      };
    }
  }

  return {
    isOpen: false,
    label: "休息中",
    message: "目前非營業時段。",
    todayWindows: todayWindows.map((w) => w.label),
    nextOpenText: null,
  };
}

export function formatTodayBusinessHours(now: Date = new Date()): string {
  const { dateStr } = getTaipeiNowParts(now);
  const windows = getWindowsForDate(dateStr);
  if (CLOSED_DATES.includes(dateStr)) return "今日公休";
  if (windows.length === 0) return "今日休息";
  return windows.map((w) => w.label).join(" / ");
}

export function getBusinessHoursNotice(now: Date = new Date()): string {
  const status = getBusinessHoursStatus(now);
  const today = formatTodayBusinessHours(now);
  const base = `營業時間：10:00–14:00 / 16:30–19:00（三、六晚上休息）。今日時段：${today}`;
  if (status.isOpen) return `${base}。目前可下單。`;
  return `${base}。${status.message} 休息時段與公休日無法接單，請改選可預訂的營業時段。`;
}

export function isWithinBusinessHours(now: Date = new Date()): boolean {
  return getBusinessHoursStatus(now).isOpen;
}
