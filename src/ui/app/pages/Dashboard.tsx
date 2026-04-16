import React, { useMemo } from "react";
import { useConductor } from "../context/ConductorContext";
import { QuickStats } from "../components/QuickStats";
import { CostBarChart } from "../components/CostBarChart";
import { SuccessDonutChart } from "../components/SuccessDonutChart";
import { SessionTable } from "../components/SessionTable";
import { ActivityFeed } from "../components/ActivityFeed";

export function Dashboard() {
  const { connected, sessions, activities, logs } = useConductor();

  const recentCompleted = useMemo(() => {
    return sessions
      .filter((s) => s.status === "completed" || s.status === "done" || s.status === "failed")
      .sort((a, b) => b.lastOutputAt - a.lastOutputAt)
      .slice(0, 10);
  }, [sessions]);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Hero Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-zinc-100">Operations Dashboard</h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Real-time visibility into autonomous agent sessions
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                connected ? "bg-emerald-400 animate-pulse" : "bg-red-400"
              }`}
            />
            <span
              className={`text-xs font-medium ${
                connected ? "text-emerald-400" : "text-red-400"
              }`}
            >
              {connected ? "Live" : "Offline"}
            </span>
          </div>
          <a
            href="#/new"
            className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-zinc-950 transition-colors"
            style={{ backgroundColor: "#10a37f" }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#0e8c6b")}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "#10a37f")}
          >
            New Run
          </a>
        </div>
      </div>

      {/* Row 1: Quick Stats */}
      <QuickStats sessions={sessions} />

      {/* Row 2: Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <div className="lg:col-span-3">
          <CostBarChart sessions={sessions} />
        </div>
        <div className="lg:col-span-2">
          <SuccessDonutChart sessions={sessions} />
        </div>
      </div>

      {/* Row 3: Recent Sessions + Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <div className="lg:col-span-3">
          <div className="space-y-0">
            <div className="px-1 pb-2">
              <h3 className="text-sm font-medium text-zinc-400">Recent Sessions</h3>
            </div>
            {recentCompleted.length > 0 ? (
              <SessionTable sessions={recentCompleted} compact />
            ) : (
              <div className="glass rounded-xl px-5 py-8 text-center text-zinc-600 text-sm">
                Completed sessions will appear here. Start a run to see results.
              </div>
            )}
          </div>
        </div>
        <div className="lg:col-span-2 min-h-[360px]">
          <ActivityFeed activities={activities} logs={logs} />
        </div>
      </div>
    </div>
  );
}
