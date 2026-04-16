import React, { useState, useEffect, useMemo } from "react";
import { useWebSocket } from "../hooks/useWebSocket";
import { SessionCard } from "../components/SessionCard";
import { LogStream } from "../components/LogStream";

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

type LogEntry = { timestamp: number; message: string };

export function ServeDashboard() {
  const { connected, lastMessage } = useWebSocket();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);

  useEffect(() => {
    if (!lastMessage) return;

    switch (lastMessage.type) {
      case "sessions":
        setSessions(lastMessage.data);
        break;
      case "session:update": {
        const updated = lastMessage.data;
        setSessions((prev) => {
          const idx = prev.findIndex((s) => s.issueId === updated.issueId);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = updated;
            return next;
          }
          return [...prev, updated];
        });
        break;
      }
      case "session:remove":
        setSessions((prev) =>
          prev.filter((s) => s.issueId !== lastMessage.issueId)
        );
        break;
      case "log":
        setLogs((prev) => [
          ...prev.slice(-200),
          { timestamp: lastMessage.timestamp, message: lastMessage.message },
        ]);
        break;
    }
  }, [lastMessage]);

  const active = useMemo(
    () =>
      sessions.filter(
        (s) =>
          s.status === "starting" ||
          s.status === "running" ||
          s.status === "waiting" ||
          s.status === "retrying"
      ),
    [sessions]
  );

  const completed = useMemo(
    () => sessions.filter((s) => s.status === "completed" || s.status === "failed"),
    [sessions]
  );

  const totalCost = sessions.reduce((sum, s) => sum + s.totalCostUsd, 0);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Connection status */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Serve Dashboard</h2>
        <div className="flex items-center gap-2 text-xs">
          <span
            className={`w-2 h-2 rounded-full ${
              connected ? "bg-emerald-500 dark:bg-emerald-400" : "bg-red-500 dark:bg-red-400"
            }`}
          />
          <span className="text-zinc-500 dark:text-zinc-400">
            {connected ? "Connected" : "Disconnected"}
          </span>
        </div>
      </div>

      {/* Stats bar */}
      <div className="grid grid-cols-4 gap-4">
        {[
          { label: "Active", value: String(active.length), color: "text-blue-700 dark:text-blue-400" },
          { label: "Completed", value: String(completed.filter((s) => s.status === "completed").length), color: "text-emerald-700 dark:text-emerald-400" },
          { label: "Failed", value: String(completed.filter((s) => s.status === "failed").length), color: "text-red-600 dark:text-red-400" },
          { label: "Total Cost", value: `$${totalCost.toFixed(2)}`, color: "text-zinc-900 dark:text-zinc-100" },
        ].map((stat) => (
          <div
            key={stat.label}
            className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg px-4 py-3"
          >
            <p className="text-xs text-zinc-400 dark:text-zinc-500">{stat.label}</p>
            <p className={`text-xl font-mono font-semibold ${stat.color}`}>
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* Active sessions */}
      {active.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-zinc-500 dark:text-zinc-400 mb-3">
            Active Sessions
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {active.map((session) => (
              <SessionCard key={session.issueId} session={session} />
            ))}
          </div>
        </div>
      )}

      {/* Completed sessions */}
      {completed.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-zinc-500 dark:text-zinc-400 mb-3">
            Recent
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {completed.slice(-6).map((session) => (
              <SessionCard key={session.issueId} session={session} />
            ))}
          </div>
        </div>
      )}

      {/* No sessions */}
      {sessions.length === 0 && (
        <div className="text-center py-16 text-zinc-400 dark:text-zinc-500">
          <p className="text-lg mb-2">No active sessions</p>
          <p className="text-sm">
            {connected
              ? "Waiting for issues to be dispatched..."
              : "Connect to a running conductor serve instance"}
          </p>
        </div>
      )}

      {/* Logs */}
      <LogStream logs={logs} />
    </div>
  );
}
