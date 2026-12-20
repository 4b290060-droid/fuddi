const SLOT_STEP_MINUTES = 15;
const MIN_LEAD_MINUTES = 15;

export interface DateOption {
  value: string; // YYYY-MM-DD
  label: string;
}

export interface TimeWindow {
  start: string; // HH:mm
  end: string;   // HH:mm
}

const DEFAULT_WINDOWS: TimeWindow[] = [
  { start: "10:00", end: "14:00" },
  { start: "16:30", end: "19:00" },
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function getUpcomingDateOptions(days = 7, now = new Date()): DateOption[] {
  const weekdays = ["日", "一", "二", "三", "四", "五", "六"];
  const options: DateOption[] = [];

  for (let i = 0; i < days; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const md = `${d.getMonth() + 1}/${d.getDate()}`;
    const tag = i === 0 ? "（今天）" : i === 1 ? "（明天）" : "";
    options.push({
      value: formatDateKey(d),
      label: `${md} (${weekdays[d.getDay()]})${tag}`,
    });
  }

  return options;
}

export function ceilToNext15Minutes(date: Date): Date {
  const copy = new Date(date.getTime());
  copy.setSeconds(0, 0);
  const remainder = copy.getMinutes() % SLOT_STEP_MINUTES;
  if (remainder !== 0) {
    copy.setMinutes(copy.getMinutes() + (SLOT_STEP_MINUTES - remainder));
  }
  return copy;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function getAvailableTimeSlots(
  dateKey: string,
  now = new Date(),
  windows: TimeWindow[] = DEFAULT_WINDOWS,
): string[] {
  if (!dateKey) return [];

  const todayKey = formatDateKey(now);
  if (dateKey < todayKey) return [];

  const isToday = dateKey === todayKey;
  const earliestToday = ceilToNext15Minutes(
    new Date(now.getTime() + MIN_LEAD_MINUTES * 60_000),
  );
  const earliestMinutes =
    earliestToday.getHours() * 60 + earliestToday.getMinutes();

  const slots: string[] = [];

  for (const win of windows) {
    const startMin = toMinutes(win.start);
    const endMin = toMinutes(win.end);

    for (let m = startMin; m <= endMin; m += SLOT_STEP_MINUTES) {
      if (isToday && m < earliestMinutes) continue;
      slots.push(`${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`);
    }
  }

  return slots;
}