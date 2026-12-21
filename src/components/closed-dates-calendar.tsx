"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type ClosedDateItem = {
  id: number;
  date: string;
  reason: string | null;
};

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

export function ClosedDatesCalendar({
  closedDates,
  busy,
  onToggleDate,
}: {
  closedDates: ClosedDateItem[];
  busy?: boolean;
  onToggleDate: (
    date: string,
    isCurrentlyClosed: boolean,
    reason: string | null,
  ) => Promise<void>;
}) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [reasonDraft, setReasonDraft] = useState("店休");

  const closedMap = useMemo(() => {
    const map = new Map<string, ClosedDateItem>();
    for (const item of closedDates) map.set(item.date, item);
    return map;
  }, [closedDates]);

  const cells = useMemo(() => {
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const list: Array<{ day: number | null; dateStr: string | null }> = [];
    for (let i = 0; i < firstDay; i++) list.push({ day: null, dateStr: null });
    for (let d = 1; d <= daysInMonth; d++) {
      list.push({
        day: d,
        dateStr: `${year}-${pad2(month + 1)}-${pad2(d)}`,
      });
    }
    return list;
  }, [year, month]);

  function shiftMonth(delta: number) {
    const next = new Date(year, month + delta, 1);
    setYear(next.getFullYear());
    setMonth(next.getMonth());
  }

  return (
    <div className="space-y-3 rounded-sm border border-line bg-paper-deep/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs tracking-[0.18em] text-ink-muted">CLOSED CALENDAR</p>
          <h3 className="font-serif-title text-base font-bold">
            {year} 年 {month + 1} 月公休日設定
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-40">
            <Input
              value={reasonDraft}
              onChange={(e) => setReasonDraft(e.target.value)}
              placeholder="公休原因（選填）"
            />
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => shiftMonth(-1)}>
            上月
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => shiftMonth(1)}>
            下月
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-xs text-ink-muted">
        {WEEKDAYS.map((w) => (
          <div key={w} className="py-1 font-medium">
            {w}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {cells.map((cell, idx) => {
          if (!cell.day || !cell.dateStr) {
            return <div key={`empty-${idx}`} className="h-12" />;
          }
          const closed = closedMap.get(cell.dateStr);
          const isClosed = Boolean(closed);
          return (
            <button
              key={cell.dateStr}
              type="button"
              disabled={busy}
              onClick={() =>
                void onToggleDate(
                  cell.dateStr!,
                  isClosed,
                  isClosed ? null : reasonDraft.trim() || null,
                )
              }
              className={`flex h-12 flex-col items-center justify-center rounded-sm border text-xs transition ${
                isClosed
                  ? "border-seal bg-seal text-white"
                  : "border-line bg-paper text-ink hover:bg-paper-deep"
              }`}
              title={
                closed?.reason
                  ? `公休：${closed.reason}`
                  : isClosed
                    ? "公休（點擊取消）"
                    : "點擊設為公休"
              }
            >
              <span className="font-semibold tabular-nums">{cell.day}</span>
              <span className="text-[10px] opacity-90">{isClosed ? "公休" : "營業"}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
