import React, { useState, useEffect } from "react";
import type { Session } from "../context/ConductorContext";
import { StatusBadge } from "./StatusBadge";

function formatDuration(ms: number): string {
  if (ms < 1000) return "0s";
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function formatCost(usd: number): string {
  return `$${usd.toFixed(2)}`;
}

function isActive(status: string): boolean {
  return status === "running" || status === "starting" || status === "waiting";
}

export function SessionTable({
  sessions,
  onSelect,
  compact,
}: {
  sessions: Session[];
  onSelect?: (session: Session) => void;
  compact?: boolean;
}) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const hasActive = sessions.some((s) => isActive(s.status));
    if (!hasActive) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [sessions]);

  if (sessions.length === 0) {
    return (
      <div className="glass rounded-xl">
        <div className="px-5 py-8 text-center text-zinc-600 text-sm">
          No sessions to display.
        </div>
      </div>
    );
  }

  return (
    <div className="glass rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-zinc-500 border-b border-zinc-800/30">
              <th className="px-5 py-2.5 font-medium">Issue</th>
              <th className="px-3 py-2.5 font-medium">State</th>
              {!compact && <th className="px-3 py-2.5 font-medium text-right">Turns</th>}
              <th className="px-3 py-2.5 font-medium text-right">Runtime</th>
              <th className="px-5 py-2.5 font-medium text-right">Cost</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((session) => {
              const runtime = isActive(session.status)
                ? now - session.startedAt
                : session.lastOutputAt - session.startedAt;
              return (
                <tr
                  key={session.issueId}
                  onClick={() => onSelect?.(session)}
                  className={`border-b border-zinc-800/20 transition-colors ${
                    onSelect ? "cursor-pointer hover:bg-zinc-800/30" : "hover:bg-zinc-800/20"
                  }`}
                >
                  <td className="px-5 py-3">
                    <div>
                      <span className="font-mono text-zinc-200 text-xs">{session.issueIdentifier}</span>
                      {!compact && (
                        <p className="text-xs text-zinc-500 truncate max-w-[200px] mt-0.5">
                          {session.issueTitle}
                        </p>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <StatusBadge status={session.status} />
                  </td>
                  {!compact && (
                    <td className="px-3 py-3 text-right font-mono text-xs text-zinc-300 tabular-nums">
                      {session.turnCount}
                    </td>
                  )}
                  <td className="px-3 py-3 text-right font-mono text-xs text-zinc-300 tabular-nums">
                    {formatDuration(Math.max(0, runtime))}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-xs text-zinc-300 tabular-nums">
                    {formatCost(session.totalCostUsd)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
