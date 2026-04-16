import React from "react";
import { StatusBadge } from "./StatusBadge";

type Session = {
  issueId: string;
  issueIdentifier: string;
  issueTitle: string;
  status: string;
  turnCount: number;
  totalCostUsd: number;
  attempt: number;
  startedAt: number;
  error?: string;
};

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

export function SessionCard({ session }: { session: Session }) {
  const duration = formatDuration(Date.now() - session.startedAt);
  const isActive =
    session.status === "starting" ||
    session.status === "running" ||
    session.status === "waiting";

  return (
    <div
      className={`rounded-lg border p-4 ${
        isActive
          ? "border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900"
          : "border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/50"
      }`}
    >
      <div className="flex items-start justify-between mb-2">
        <div>
          <span className="text-sm font-mono font-medium text-zinc-800 dark:text-zinc-200">
            {session.issueIdentifier}
          </span>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 line-clamp-1">
            {session.issueTitle}
          </p>
        </div>
        <StatusBadge status={session.status} />
      </div>

      <div className="grid grid-cols-3 gap-2 mt-3 text-xs">
        <div>
          <span className="text-zinc-400 dark:text-zinc-500">Turn</span>
          <p className="text-zinc-700 dark:text-zinc-300 font-mono">{session.turnCount}</p>
        </div>
        <div>
          <span className="text-zinc-400 dark:text-zinc-500">Cost</span>
          <p className="text-zinc-700 dark:text-zinc-300 font-mono">${session.totalCostUsd.toFixed(2)}</p>
        </div>
        <div>
          <span className="text-zinc-400 dark:text-zinc-500">Duration</span>
          <p className="text-zinc-700 dark:text-zinc-300 font-mono">{duration}</p>
        </div>
      </div>

      {session.attempt > 1 && (
        <p className="text-xs text-purple-600 dark:text-purple-400 mt-2">
          Attempt {session.attempt}
        </p>
      )}

      {session.error && (
        <p className="text-xs text-red-600 dark:text-red-400 mt-2 truncate" title={session.error}>
          {session.error}
        </p>
      )}
    </div>
  );
}
