import React, { useEffect, useMemo, useState } from "react";
import { useConductor } from "../context/ConductorContext";
import { StatusBadge } from "../components/StatusBadge";
import { AgentOutputStream } from "../components/AgentOutputStream";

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

function formatTime(ts: number): string {
  return new Date(ts).toLocaleString();
}

function isActive(status: string): boolean {
  return status === "running" || status === "starting" || status === "waiting";
}

export function SessionDetail({ sessionId }: { sessionId: string }) {
  const { sessions, sessionOutputs, subscribe, unsubscribe } = useConductor();
  const [actionLoading, setActionLoading] = useState(false);
  const [now, setNow] = useState(Date.now());

  const session = useMemo(
    () => sessions.find((s) => s.issueId === sessionId) ?? null,
    [sessions, sessionId],
  );

  // Subscribe to output
  useEffect(() => {
    if (!sessionId) return;
    subscribe(sessionId);
    return () => unsubscribe(sessionId);
  }, [sessionId, subscribe, unsubscribe]);

  // Tick for running duration
  useEffect(() => {
    if (!session || !isActive(session.status)) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [session?.status]);

  const handleStop = async () => {
    setActionLoading(true);
    try {
      await fetch(`/api/sessions/${sessionId}/stop`, { method: "POST" });
    } catch {}
    setActionLoading(false);
  };

  const handleRetry = async () => {
    setActionLoading(true);
    try {
      await fetch(`/api/sessions/${sessionId}/retry`, { method: "POST" });
    } catch {}
    setActionLoading(false);
  };

  if (!session) {
    return (
      <div className="p-6 max-w-7xl mx-auto">
        <a href="#/sessions" className="text-xs text-emerald-400 hover:text-emerald-300 transition-colors">
          &larr; Back to sessions
        </a>
        <div className="mt-12 text-center text-zinc-500 text-sm">Session not found.</div>
      </div>
    );
  }

  const outputLines = sessionOutputs.get(sessionId) ?? [];
  const runtime = isActive(session.status)
    ? now - session.startedAt
    : session.lastOutputAt - session.startedAt;

  const metadataRows = [
    { label: "Status", value: session.status },
    { label: "Attempt", value: String(session.attempt) },
    { label: "Workspace", value: session.workspacePath ?? "N/A" },
    { label: "Session ID", value: session.sessionId ?? "N/A" },
    { label: "Started At", value: formatTime(session.startedAt) },
    { label: "Last Output", value: session.lastOutputAt ? formatTime(session.lastOutputAt) : "N/A" },
    { label: "Duration", value: formatDuration(Math.max(0, runtime)) },
    { label: "Turns", value: String(session.turnCount) },
    { label: "Cost", value: formatCost(session.totalCostUsd) },
  ];

  if (session.error) {
    metadataRows.push({ label: "Error", value: session.error });
  }
  if (session.retryAt) {
    metadataRows.push({ label: "Retry At", value: formatTime(session.retryAt) });
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      {/* Back link */}
      <a href="#/sessions" className="text-xs text-emerald-400 hover:text-emerald-300 transition-colors">
        &larr; Back to sessions
      </a>

      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <h1 className="text-lg font-semibold text-zinc-100 font-mono">{session.issueIdentifier}</h1>
            <StatusBadge status={session.status} />
          </div>
          <p className="text-sm text-zinc-400">{session.issueTitle}</p>
          <div className="flex items-center gap-4 mt-2 text-xs text-zinc-500">
            <span className="font-mono tabular-nums">{formatCost(session.totalCostUsd)}</span>
            <span className="font-mono tabular-nums">{session.turnCount} turns</span>
            <span className="font-mono tabular-nums">{formatDuration(Math.max(0, runtime))}</span>
          </div>
        </div>
        <div className="flex gap-2">
          {isActive(session.status) && (
            <button
              onClick={handleStop}
              disabled={actionLoading}
              className="px-3 py-1.5 rounded-md text-xs font-medium bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 transition-colors disabled:opacity-50"
            >
              Stop
            </button>
          )}
          {session.status === "failed" && (
            <button
              onClick={handleRetry}
              disabled={actionLoading}
              className="px-3 py-1.5 rounded-md text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors disabled:opacity-50"
            >
              Retry
            </button>
          )}
        </div>
      </div>

      {/* Two columns */}
      <div className="grid grid-cols-3 gap-5" style={{ height: "calc(100vh - 240px)" }}>
        {/* Left: Agent output */}
        <div className="col-span-2 min-h-0">
          <AgentOutputStream lines={outputLines} />
        </div>

        {/* Right: Metadata */}
        <div className="glass rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-zinc-800/50 shrink-0">
            <h3 className="text-sm font-medium text-zinc-300">Session Details</h3>
          </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {metadataRows.map((row) => (
              <div key={row.label}>
                <dt className="text-[10px] uppercase tracking-wider text-zinc-600 mb-0.5">{row.label}</dt>
                <dd className="text-xs text-zinc-300 font-mono break-all">{row.value}</dd>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
