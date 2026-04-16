import React, { useState, useEffect, useMemo } from "react";
import type { Session } from "../context/ConductorContext";

function formatCost(usd: number): string {
  return `$${usd.toFixed(2)}`;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return "0s";
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="glass-card rounded-xl px-5 py-4 flex flex-col gap-1">
      <p className="text-xs text-zinc-500 font-medium">{label}</p>
      <p className="text-2xl font-mono font-semibold tabular-nums text-zinc-100">{value}</p>
      {sub && <p className="text-[11px] text-zinc-500">{sub}</p>}
    </div>
  );
}

export function QuickStats({ sessions }: { sessions: Session[] }) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const running = useMemo(
    () => sessions.filter((s) => s.status === "running" || s.status === "starting" || s.status === "waiting"),
    [sessions],
  );

  const completed = useMemo(
    () => sessions.filter((s) => s.status === "completed" || s.status === "done"),
    [sessions],
  );

  const failed = useMemo(
    () => sessions.filter((s) => s.status === "failed"),
    [sessions],
  );

  const totalCost = useMemo(
    () => sessions.reduce((sum, s) => sum + s.totalCostUsd, 0),
    [sessions],
  );

  const successRate = useMemo(() => {
    const denom = completed.length + failed.length;
    if (denom === 0) return null;
    return (completed.length / denom) * 100;
  }, [completed, failed]);

  const avgTurns = useMemo(() => {
    const finished = sessions.filter((s) => s.status === "completed" || s.status === "done" || s.status === "failed");
    if (finished.length === 0) return null;
    return finished.reduce((sum, s) => sum + s.turnCount, 0) / finished.length;
  }, [sessions]);

  const totalRuntime = useMemo(
    () => running.reduce((sum, s) => sum + (now - s.startedAt), 0),
    [running, now],
  );

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
      <StatCard
        label="Running"
        value={String(running.length)}
        sub={running.length > 0 ? `${formatDuration(totalRuntime)} total` : "idle"}
      />
      <StatCard
        label="Completed"
        value={String(completed.length)}
      />
      <StatCard
        label="Failed"
        value={String(failed.length)}
      />
      <StatCard
        label="Total Cost"
        value={formatCost(totalCost)}
        sub={sessions.length > 0 ? `${formatCost(totalCost / sessions.length)} avg` : undefined}
      />
      <StatCard
        label="Success Rate"
        value={successRate !== null ? `${successRate.toFixed(0)}%` : "--"}
        sub={successRate !== null ? `${completed.length}/${completed.length + failed.length}` : "no data"}
      />
      <StatCard
        label="Avg Turns"
        value={avgTurns !== null ? avgTurns.toFixed(1) : "--"}
        sub={avgTurns !== null ? "per session" : "no data"}
      />
    </div>
  );
}
