import React, { useState, useMemo, useEffect } from "react";
import { useConductor } from "../context/ConductorContext";
import type { Session } from "../context/ConductorContext";
import { SessionTable } from "../components/SessionTable";
import { StatusBadge } from "../components/StatusBadge";
import { AgentOutputStream } from "../components/AgentOutputStream";

type FilterTab = "all" | "running" | "completed" | "failed" | "retrying";

const FILTERS: { key: FilterTab; label: string; match: (s: Session) => boolean }[] = [
  { key: "all", label: "All", match: () => true },
  { key: "running", label: "Running", match: (s) => s.status === "running" || s.status === "starting" || s.status === "waiting" },
  { key: "completed", label: "Completed", match: (s) => s.status === "completed" || s.status === "done" },
  { key: "failed", label: "Failed", match: (s) => s.status === "failed" },
  { key: "retrying", label: "Retrying", match: (s) => s.status === "retrying" },
];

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

export function Sessions() {
  const { sessions, sessionOutputs, subscribe, unsubscribe } = useConductor();
  const [activeFilter, setActiveFilter] = useState<FilterTab>("all");
  const [selectedSession, setSelectedSession] = useState<Session | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const filtered = useMemo(() => {
    const filter = FILTERS.find((f) => f.key === activeFilter)!;
    return sessions.filter(filter.match);
  }, [sessions, activeFilter]);

  // Keep selected session in sync with live data
  const liveSelected = useMemo(() => {
    if (!selectedSession) return null;
    return sessions.find((s) => s.issueId === selectedSession.issueId) ?? null;
  }, [sessions, selectedSession]);

  // Subscribe/unsubscribe to output when panel opens/closes
  useEffect(() => {
    if (!liveSelected) return;
    subscribe(liveSelected.issueId);
    return () => unsubscribe(liveSelected.issueId);
  }, [liveSelected?.issueId, subscribe, unsubscribe]);

  const handleStop = async (session: Session) => {
    setActionLoading(true);
    try {
      await fetch(`/api/sessions/${session.issueId}/stop`, { method: "POST" });
    } catch {}
    setActionLoading(false);
  };

  const handleRetry = async (session: Session) => {
    setActionLoading(true);
    try {
      await fetch(`/api/sessions/${session.issueId}/retry`, { method: "POST" });
    } catch {}
    setActionLoading(false);
  };

  const outputLines = liveSelected ? sessionOutputs.get(liveSelected.issueId) ?? [] : [];
  const runtime = liveSelected
    ? isActive(liveSelected.status)
      ? Date.now() - liveSelected.startedAt
      : liveSelected.lastOutputAt - liveSelected.startedAt
    : 0;

  return (
    <div className="flex h-full">
      {/* Main content */}
      <div className={`flex-1 min-w-0 transition-all duration-300 ${liveSelected ? "mr-[40%]" : ""}`}>
        <div className="p-6 max-w-7xl mx-auto space-y-5">
          <h1 className="text-lg font-semibold text-zinc-100">Sessions</h1>

          {/* Filter tabs */}
          <div className="flex gap-1 bg-zinc-900/50 rounded-lg p-1 w-fit">
            {FILTERS.map((filter) => {
              const count = sessions.filter(filter.match).length;
              const isActive = activeFilter === filter.key;
              return (
                <button
                  key={filter.key}
                  onClick={() => setActiveFilter(filter.key)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 ${
                    isActive
                      ? "bg-emerald-500/15 text-emerald-400"
                      : "text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800/50"
                  }`}
                >
                  {filter.label}
                  <span
                    className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-full ${
                      isActive ? "bg-emerald-500/20 text-emerald-400" : "bg-zinc-800 text-zinc-500"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Sessions table or empty state */}
          {sessions.length === 0 ? (
            <div className="glass rounded-xl py-16 text-center">
              <p className="text-zinc-500 text-sm">No sessions yet. Start a run or configure serve mode.</p>
            </div>
          ) : (
            <SessionTable sessions={filtered} onSelect={(s) => setSelectedSession(s)} />
          )}
        </div>
      </div>

      {/* Slide-in panel */}
      {liveSelected && (
        <div className="fixed right-0 top-0 h-full w-[40%] bg-zinc-950 border-l border-zinc-800 flex flex-col z-50 shadow-2xl">
          {/* Panel header */}
          <div className="px-5 py-4 border-b border-zinc-800 shrink-0">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-mono text-sm text-zinc-200 shrink-0">{liveSelected.issueIdentifier}</span>
                <StatusBadge status={liveSelected.status} />
              </div>
              <button
                onClick={() => setSelectedSession(null)}
                className="text-zinc-500 hover:text-zinc-300 transition-colors p-1 -mr-1"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <p className="text-xs text-zinc-400 truncate mb-3">{liveSelected.issueTitle}</p>
            <div className="flex items-center gap-4 text-xs text-zinc-500">
              <span className="font-mono tabular-nums">{formatCost(liveSelected.totalCostUsd)}</span>
              <span className="font-mono tabular-nums">{liveSelected.turnCount} turns</span>
              <span className="font-mono tabular-nums">{formatDuration(Math.max(0, runtime))}</span>
              {liveSelected.attempt > 1 && <span>Attempt {liveSelected.attempt}</span>}
            </div>
            {/* Action buttons */}
            <div className="flex gap-2 mt-3">
              {isActive(liveSelected.status) && (
                <button
                  onClick={() => handleStop(liveSelected)}
                  disabled={actionLoading}
                  className="px-3 py-1.5 rounded-md text-xs font-medium bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 transition-colors disabled:opacity-50"
                >
                  Stop
                </button>
              )}
              {liveSelected.status === "failed" && (
                <button
                  onClick={() => handleRetry(liveSelected)}
                  disabled={actionLoading}
                  className="px-3 py-1.5 rounded-md text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors disabled:opacity-50"
                >
                  Retry
                </button>
              )}
            </div>
          </div>

          {/* Output stream */}
          <div className="flex-1 min-h-0 p-4">
            {isActive(liveSelected.status) || outputLines.length > 0 ? (
              <AgentOutputStream lines={outputLines} />
            ) : (
              <div className="flex items-center justify-center h-full text-zinc-600 text-sm">
                No output available
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
