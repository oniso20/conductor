import React, { useMemo } from "react";
import type { Session } from "../context/ConductorContext";

function dayLabel(date: Date): string {
  return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function shortDay(date: Date): string {
  return date.toLocaleDateString("en-US", { weekday: "short" });
}

export function CostBarChart({ sessions }: { sessions: Session[] }) {
  const days = useMemo(() => {
    const now = new Date();
    const result: { label: string; shortLabel: string; cost: number }[] = [];

    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      d.setHours(0, 0, 0, 0);
      const dayStart = d.getTime();
      const dayEnd = dayStart + 86400000;

      const dayCost = sessions
        .filter((s) => s.startedAt >= dayStart && s.startedAt < dayEnd)
        .reduce((sum, s) => sum + s.totalCostUsd, 0);

      result.push({
        label: dayLabel(d),
        shortLabel: i === 0 ? "Today" : shortDay(d),
        cost: dayCost,
      });
    }

    return result;
  }, [sessions]);

  const maxCost = Math.max(...days.map((d) => d.cost), 0.01);

  return (
    <div className="glass rounded-xl flex flex-col h-full">
      <div className="px-5 py-3 border-b border-zinc-800/50 flex items-center justify-between shrink-0">
        <h3 className="text-sm font-medium text-zinc-300">Cost (7 days)</h3>
        <span className="text-xs text-zinc-600 tabular-nums font-mono">
          ${days.reduce((s, d) => s + d.cost, 0).toFixed(2)} total
        </span>
      </div>

      <div className="flex-1 flex items-end gap-2 px-5 pb-3 pt-6 min-h-[180px]">
        {days.map((day, i) => {
          const pct = (day.cost / maxCost) * 100;
          const heightPct = Math.max(pct, day.cost > 0 ? 4 : 0);
          return (
            <div key={i} className="flex-1 flex flex-col items-center gap-1 group">
              <span className="text-[10px] font-mono tabular-nums text-zinc-500 opacity-0 group-hover:opacity-100 transition-opacity">
                ${day.cost.toFixed(2)}
              </span>
              <div className="w-full flex justify-center" style={{ height: "120px" }}>
                <div className="w-full max-w-[40px] flex flex-col justify-end h-full">
                  <div
                    className="w-full rounded-t-md transition-all duration-300"
                    style={{
                      height: `${heightPct}%`,
                      backgroundColor: day.cost > 0 ? "#10a37f" : "transparent",
                      opacity: day.cost > 0 ? 0.8 : 0,
                    }}
                  />
                </div>
              </div>
              <span className="text-[10px] text-zinc-500 mt-1">{day.shortLabel}</span>
            </div>
          );
        })}
      </div>

      {days.every((d) => d.cost === 0) && (
        <div className="text-center text-zinc-600 text-xs pb-4 -mt-12">
          No costs recorded yet
        </div>
      )}
    </div>
  );
}
