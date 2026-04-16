import React, { useState, useMemo } from "react";
import { useConductor } from "../context/ConductorContext";
import type { Session } from "../context/ConductorContext";
import { CostBarChart } from "../components/CostBarChart";
import { SuccessDonutChart } from "../components/SuccessDonutChart";

type DateRange = 7 | 14 | 30;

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

export function Analytics() {
  const { sessions } = useConductor();
  const [dateRange, setDateRange] = useState<DateRange>(7);

  const cutoff = useMemo(() => Date.now() - dateRange * 86400000, [dateRange]);

  const filteredSessions = useMemo(
    () => sessions.filter((s) => s.startedAt >= cutoff),
    [sessions, cutoff],
  );

  const stats = useMemo(() => {
    const total = filteredSessions.length;
    const completed = filteredSessions.filter(
      (s) => s.status === "completed" || s.status === "done",
    ).length;
    const totalCost = filteredSessions.reduce((sum, s) => sum + s.totalCostUsd, 0);
    const avgCost = total > 0 ? totalCost / total : 0;
    const avgTurns =
      total > 0 ? filteredSessions.reduce((sum, s) => sum + s.turnCount, 0) / total : 0;
    const durations = filteredSessions.map((s) =>
      Math.max(0, s.lastOutputAt - s.startedAt),
    );
    const avgDuration =
      durations.length > 0 ? durations.reduce((a, b) => a + b, 0) / durations.length : 0;
    const successRate = total > 0 ? (completed / total) * 100 : 0;

    return { total, completed, totalCost, avgCost, avgTurns, avgDuration, successRate };
  }, [filteredSessions]);

  const topExpensive = useMemo(
    () =>
      [...filteredSessions]
        .sort((a, b) => b.totalCostUsd - a.totalCostUsd)
        .slice(0, 5),
    [filteredSessions],
  );

  const topLongest = useMemo(
    () =>
      [...filteredSessions]
        .sort(
          (a, b) =>
            b.lastOutputAt - b.startedAt - (a.lastOutputAt - a.startedAt),
        )
        .slice(0, 5),
    [filteredSessions],
  );

  const dateRangeOptions: { value: DateRange; label: string }[] = [
    { value: 7, label: "7d" },
    { value: 14, label: "14d" },
    { value: 30, label: "30d" },
  ];

  if (sessions.length === 0) {
    return (
      <div className="p-6 max-w-7xl mx-auto">
        <h1 className="text-lg font-semibold text-zinc-100 mb-6">Analytics</h1>
        <div className="glass rounded-xl py-16 text-center">
          <p className="text-zinc-500 text-sm">Run some agents to see analytics here.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-zinc-100">Analytics</h1>

        {/* Date range selector */}
        <div className="flex gap-1 bg-zinc-900/50 rounded-lg p-1">
          {dateRangeOptions.map((opt) => (
            <button
              key={opt.value}
              onClick={() => setDateRange(opt.value)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                dateRange === opt.value
                  ? "bg-emerald-500/15 text-emerald-400"
                  : "text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800/50"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Row 1: Charts */}
      <div className="grid grid-cols-2 gap-5" style={{ minHeight: "280px" }}>
        <CostBarChart sessions={filteredSessions} />
        <SuccessDonutChart sessions={filteredSessions} />
      </div>

      {/* Row 2: Stats table */}
      <div className="glass rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-zinc-800/50">
          <h3 className="text-sm font-medium text-zinc-300">Performance Metrics</h3>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-zinc-500 border-b border-zinc-800/30">
              <th className="px-5 py-2.5 font-medium">Metric</th>
              <th className="px-5 py-2.5 font-medium text-right">Value</th>
            </tr>
          </thead>
          <tbody>
            {[
              { metric: "Total Runs", value: String(stats.total) },
              { metric: "Success Rate", value: `${stats.successRate.toFixed(1)}%` },
              { metric: "Total Cost", value: formatCost(stats.totalCost) },
              { metric: "Avg Cost per Run", value: formatCost(stats.avgCost) },
              { metric: "Avg Turns", value: stats.avgTurns.toFixed(1) },
              { metric: "Avg Duration", value: formatDuration(stats.avgDuration) },
            ].map((row) => (
              <tr key={row.metric} className="border-b border-zinc-800/20 hover:bg-zinc-800/20 transition-colors">
                <td className="px-5 py-3 text-xs text-zinc-400">{row.metric}</td>
                <td className="px-5 py-3 text-right font-mono text-xs text-zinc-200 tabular-nums">{row.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Row 3: Top sessions */}
      <div className="grid grid-cols-2 gap-5">
        {/* Most Expensive */}
        <div className="glass rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-zinc-800/50">
            <h3 className="text-sm font-medium text-zinc-300">Most Expensive</h3>
          </div>
          {topExpensive.length === 0 ? (
            <div className="px-5 py-6 text-center text-xs text-zinc-600">No data</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-zinc-500 border-b border-zinc-800/30">
                  <th className="px-5 py-2 font-medium">Issue</th>
                  <th className="px-3 py-2 font-medium text-right">Cost</th>
                  <th className="px-5 py-2 font-medium text-right">Turns</th>
                </tr>
              </thead>
              <tbody>
                {topExpensive.map((s) => (
                  <SessionRow key={s.issueId} session={s} valueType="cost" />
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Longest Running */}
        <div className="glass rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-zinc-800/50">
            <h3 className="text-sm font-medium text-zinc-300">Longest Running</h3>
          </div>
          {topLongest.length === 0 ? (
            <div className="px-5 py-6 text-center text-xs text-zinc-600">No data</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-zinc-500 border-b border-zinc-800/30">
                  <th className="px-5 py-2 font-medium">Issue</th>
                  <th className="px-3 py-2 font-medium text-right">Duration</th>
                  <th className="px-5 py-2 font-medium text-right">Cost</th>
                </tr>
              </thead>
              <tbody>
                {topLongest.map((s) => (
                  <SessionRow key={s.issueId} session={s} valueType="duration" />
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

function SessionRow({ session, valueType }: { session: Session; valueType: "cost" | "duration" }) {
  const duration = Math.max(0, session.lastOutputAt - session.startedAt);
  return (
    <tr className="border-b border-zinc-800/20 hover:bg-zinc-800/20 transition-colors">
      <td className="px-5 py-2.5">
        <a
          href={`#/sessions/${session.issueId}`}
          className="font-mono text-xs text-zinc-200 hover:text-emerald-400 transition-colors"
        >
          {session.issueIdentifier}
        </a>
        <p className="text-[10px] text-zinc-600 truncate max-w-[160px]">{session.issueTitle}</p>
      </td>
      {valueType === "cost" ? (
        <>
          <td className="px-3 py-2.5 text-right font-mono text-xs text-zinc-300 tabular-nums">
            ${session.totalCostUsd.toFixed(2)}
          </td>
          <td className="px-5 py-2.5 text-right font-mono text-xs text-zinc-400 tabular-nums">
            {session.turnCount}
          </td>
        </>
      ) : (
        <>
          <td className="px-3 py-2.5 text-right font-mono text-xs text-zinc-300 tabular-nums">
            {formatDuration(duration)}
          </td>
          <td className="px-5 py-2.5 text-right font-mono text-xs text-zinc-400 tabular-nums">
            ${session.totalCostUsd.toFixed(2)}
          </td>
        </>
      )}
    </tr>
  );
}

