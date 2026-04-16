import React from "react";
import { useFetch } from "../hooks/useFetch";
import { StatusBadge } from "../components/StatusBadge";

type PipelineRun = {
  id: number;
  pipelineName: string;
  inputSummary: string;
  startedAt: string;
  completedAt: string | null;
  success: boolean | null;
  durationMs: number | null;
};

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${s % 60}s`;
}

function relativeTime(dateStr: string): string {
  const ms = Date.now() - new Date(dateStr).getTime();
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

export function PipelineRuns() {
  const { data: runs, loading, error } = useFetch<PipelineRun[]>("/api/pipeline/runs");

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100 mb-6">Pipeline Runs</h2>

      {loading && (
        <p className="text-zinc-400 dark:text-zinc-500 text-center py-12">Loading...</p>
      )}
      {error && (
        <p className="text-red-600 dark:text-red-400 text-center py-12">Error: {error}</p>
      )}

      {runs && runs.length === 0 && (
        <div className="text-center py-16 text-zinc-400 dark:text-zinc-500">
          <p className="text-lg mb-2">No pipeline runs yet</p>
          <p className="text-sm">Run a pipeline with: conductor run config.yaml</p>
        </div>
      )}

      {runs && runs.length > 0 && (
        <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50">
                <th className="text-left px-4 py-2.5 text-xs font-medium text-zinc-400 dark:text-zinc-500">Pipeline</th>
                <th className="text-left px-4 py-2.5 text-xs font-medium text-zinc-400 dark:text-zinc-500">Input</th>
                <th className="text-left px-4 py-2.5 text-xs font-medium text-zinc-400 dark:text-zinc-500">Status</th>
                <th className="text-left px-4 py-2.5 text-xs font-medium text-zinc-400 dark:text-zinc-500">Duration</th>
                <th className="text-left px-4 py-2.5 text-xs font-medium text-zinc-400 dark:text-zinc-500">Started</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr
                  key={run.id}
                  className="border-b border-zinc-200 dark:border-zinc-800/50 hover:bg-zinc-100 dark:hover:bg-zinc-800/30 cursor-pointer transition-colors"
                  onClick={() => (window.location.hash = `#/runs/${run.id}`)}
                >
                  <td className="px-4 py-3 font-mono text-zinc-800 dark:text-zinc-200">
                    {run.pipelineName}
                  </td>
                  <td className="px-4 py-3 text-zinc-500 dark:text-zinc-400 max-w-xs truncate">
                    {run.inputSummary || "-"}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      status={
                        run.success === null
                          ? "running"
                          : run.success
                            ? "completed"
                            : "failed"
                      }
                    />
                  </td>
                  <td className="px-4 py-3 text-zinc-500 dark:text-zinc-400 font-mono text-xs">
                    {run.durationMs ? formatDuration(run.durationMs) : "-"}
                  </td>
                  <td className="px-4 py-3 text-zinc-400 dark:text-zinc-500 text-xs">
                    {relativeTime(run.startedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
