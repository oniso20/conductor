import React, { useMemo } from "react";
import type { Session } from "../context/ConductorContext";

export function SuccessDonutChart({ sessions }: { sessions: Session[] }) {
  const counts = useMemo(() => {
    const completed = sessions.filter((s) => s.status === "completed" || s.status === "done").length;
    const failed = sessions.filter((s) => s.status === "failed").length;
    const running = sessions.filter(
      (s) => s.status === "running" || s.status === "starting" || s.status === "waiting" || s.status === "retrying",
    ).length;
    return { completed, failed, running, total: completed + failed + running };
  }, [sessions]);

  const gradient = useMemo(() => {
    if (counts.total === 0) return "conic-gradient(#3f3f46 0deg 360deg)";

    const completedDeg = (counts.completed / counts.total) * 360;
    const failedDeg = (counts.failed / counts.total) * 360;
    const runningDeg = (counts.running / counts.total) * 360;

    let offset = 0;
    const stops: string[] = [];

    if (counts.completed > 0) {
      stops.push(`#10a37f ${offset}deg ${offset + completedDeg}deg`);
      offset += completedDeg;
    }
    if (counts.failed > 0) {
      stops.push(`#f87171 ${offset}deg ${offset + failedDeg}deg`);
      offset += failedDeg;
    }
    if (counts.running > 0) {
      stops.push(`#60a5fa ${offset}deg ${offset + runningDeg}deg`);
      offset += runningDeg;
    }

    return `conic-gradient(${stops.join(", ")})`;
  }, [counts]);

  const legendItems = [
    { label: "Completed", count: counts.completed, color: "bg-emerald-400" },
    { label: "Failed", count: counts.failed, color: "bg-red-400" },
    { label: "Running", count: counts.running, color: "bg-blue-400" },
  ];

  return (
    <div className="glass rounded-xl flex flex-col h-full">
      <div className="px-5 py-3 border-b border-zinc-800/50 shrink-0">
        <h3 className="text-sm font-medium text-zinc-300">Session Breakdown</h3>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center px-5 py-6 gap-5">
        <div className="relative">
          <div
            className="w-32 h-32 rounded-full"
            style={{ background: gradient }}
          />
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-20 h-20 rounded-full bg-zinc-950 flex items-center justify-center">
              <span className="text-lg font-mono font-semibold tabular-nums text-zinc-200">
                {counts.total}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 w-full max-w-[200px]">
          {legendItems.map((item) => (
            <div key={item.label} className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span className={`w-2.5 h-2.5 rounded-full ${item.color}`} />
                <span className="text-zinc-400">{item.label}</span>
              </div>
              <span className="font-mono tabular-nums text-zinc-300">{item.count}</span>
            </div>
          ))}
        </div>

        {counts.total === 0 && (
          <p className="text-xs text-zinc-600 text-center">No sessions to display</p>
        )}
      </div>
    </div>
  );
}
