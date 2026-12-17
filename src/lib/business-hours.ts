export type BusinessWindow = {
  dayOfWeek: number; // 0=Sun ... 6=Sat
  open: string; // HH:mm
  close: string; // HH:mm
  label: string;
};

export type BusinessHoursStatus = {
  isOpen: boolean;
  label: "營業中" | "休息中";
  message: string;
  todayWindows: string[];
  nextOpenText: string | null;
};

/**
 * 富地食堂營業時間規則（可集中調整）
 * 每天 10:00–14:00 / 16:30–19:00（三、六晚上休息）
 */
export const FOODIE_BUSINESS_WINDOWS: BusinessWindow[] = [
  { dayOfWeek: 0, open: "10:00", close: "14:00", label: "10:00–14:00" },
  { dayOfWeek: 0, open: "16:30", close: "19:00", label: "16:30–19:00" },
  { dayOfWeek: 1, open: "10:00", close: "14:00", label: "10:00–14:00" },
  { dayOfWeek: 1, open: "16:30", close: "19:00", label: "16:30–19:00" },
  { dayOfWeek: 2, open: "10:00", close: "14:00", label: "10:00–14:00" },
  { dayOfWeek: 2, open: "16:30", close: "19:00", label: "16:30–19:00" },
  { dayOfWeek: 3, open: "10:00", close: "14:00", label: "10:00–14:00" }, // Wed night off
  { dayOfWeek: 4, open: "10:00", close: "14:00", label: "10:00–14:00" },
  { dayOfWeek: 4, open: "16:30", close: "19:00", label: "16:30–19:00" },
  { dayOfWeek: 5, open: "10:00", close: "14:00", label: "10:00–14:00" },
  { dayOfWeek: 5, open: "16:30", close: "19:00", label: "16:30–19:00" },
  { dayOfWeek: 6, open: "10:00", close: "14:00", label: "10:00–14:00" }, // Sat night off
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

function getWindowsForDay(dayOfWeek: number): BusinessWindow[] {
  return FOODIE_BUSINESS_WINDOWS.filter((w) => w.dayOfWeek === dayOfWeek).sort(
    (a, b) => parseHHmm(a.open) - parseHHmm(b.open),
  );
}

export function getBusinessHoursStatus(now: Date = new Date()): BusinessHoursStatus {
  const day = now.getDay();
  const minutes = now.getHours() * 60 + now.getMinutes();
  const todayWindows = getWindowsForDay(day);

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

  for (let offset = 1; offset <= 7; offset++) {
    const nextDay = (day + offset) % 7;
    const windows = getWindowsForDay(nextDay);
    if (windows.length > 0) {
      const first = windows[0];
      const prefix = offset === 1 ? "明天" : DAY_LABELS[nextDay];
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
  const windows = getWindowsForDay(now.getDay());
  if (windows.length === 0) return "今日休息";
  return windows.map((w) => w.label).join(" / ");
}

export function getBusinessHoursNotice(now: Date = new Date()): string {
  const status = getBusinessHoursStatus(now);
  const today = formatTodayBusinessHours(now);
  const base = `今日時段：${today}（三、六晚上休息）`;
  if (status.isOpen) return `${base}。目前可下單，店家將依營業時段處理。`;
  return `${base}。${status.message} 仍可先送出訂單（測試/預約用途），店家可依實際營業狀況確認。`;
}

export function isWithinBusinessHours(now: Date = new Date()): boolean {
  return getBusinessHoursStatus(now).isOpen;
}

// Small helper for debug/testing if needed.
export function _debugMinutes(hhmm: string) {
  return parseHHmm(hhmm);
}