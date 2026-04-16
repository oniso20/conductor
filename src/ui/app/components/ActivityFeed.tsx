import React, { useEffect, useRef, useMemo } from "react";
import type { ActivityEvent, LogEntry } from "../context/ConductorContext";

type MergedEntry = {
  key: string;
  timestamp: number;
  type: string;
  text: string;
  identifier?: string;
};

function relativeTime(ts: number, now: number): string {
  const diff = Math.max(0, now - ts);
  const s = Math.floor(diff / 1000);
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return `${h}h ago`;
}

function typeIcon(type: string): { color: string; symbol: string } {
  switch (type) {
    case "completed":
    case "done":
      return { color: "text-emerald-400", symbol: "\u2713" };
    case "failed":
    case "error":
      return { color: "text-red-400", symbol: "\u2717" };
    case "started":
    case "running":
    case "starting":
      return { color: "text-blue-400", symbol: "\u25B6" };
    case "retry":
    case "retrying":
      return { color: "text-yellow-400", symbol: "\u21BB" };
    case "log":
      return { color: "text-zinc-500", symbol: "\u2022" };
    default:
      return { color: "text-zinc-400", symbol: "\u2022" };
  }
}

export function ActivityFeed({
  activities,
  logs,
}: {
  activities: ActivityEvent[];
  logs: LogEntry[];
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const shouldAutoScroll = useRef(true);

  const merged = useMemo<MergedEntry[]>(() => {
    const items: MergedEntry[] = [];

    activities.forEach((a, i) => {
      items.push({
        key: `a-${i}-${a.timestamp}`,
        timestamp: a.timestamp,
        type: a.type,
        text: a.detail ?? a.type,
        identifier: a.issueIdentifier,
      });
    });

    logs.forEach((l, i) => {
      items.push({
        key: `l-${i}-${l.timestamp}`,
        timestamp: l.timestamp,
        type: "log",
        text: l.message,
      });
    });

    items.sort((a, b) => a.timestamp - b.timestamp);
    return items.slice(-50);
  }, [activities, logs]);

  const now = Date.now();

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handleScroll = () => {
      shouldAutoScroll.current = el.scrollTop + el.clientHeight >= el.scrollHeight - 30;
    };
    el.addEventListener("scroll", handleScroll);
    return () => el.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    if (shouldAutoScroll.current && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [merged]);

  return (
    <div className="glass rounded-xl flex flex-col h-full">
      <div className="px-5 py-3 border-b border-zinc-800/50 flex items-center justify-between shrink-0">
        <h3 className="text-sm font-medium text-zinc-300">Activity Feed</h3>
        <span className="text-xs text-zinc-600 tabular-nums">{merged.length} events</span>
      </div>

      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto scrollbar-thin px-4 py-2 space-y-1 min-h-0"
      >
        {merged.length === 0 ? (
          <div className="py-8 text-center text-zinc-600 text-sm">
            No activity yet. Events will appear here in real time.
          </div>
        ) : (
          merged.map((entry) => {
            const icon = typeIcon(entry.type);
            return (
              <div
                key={entry.key}
                className="flex items-start gap-2.5 py-1.5 text-xs group"
              >
                <span className={`${icon.color} mt-0.5 w-4 text-center shrink-0 font-mono`}>
                  {icon.symbol}
                </span>
                <div className="flex-1 min-w-0">
                  <span className="text-zinc-300">
                    {entry.identifier && (
                      <span className="font-mono text-zinc-400 mr-1.5">{entry.identifier}</span>
                    )}
                    {entry.text}
                  </span>
                </div>
                <span className="text-zinc-600 tabular-nums shrink-0 ml-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  {relativeTime(entry.timestamp, now)}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
