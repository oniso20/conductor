import React from "react";
import { useFetch } from "../hooks/useFetch";
import { StatusBadge } from "../components/StatusBadge";

type RunDetail = {
  id: number;
  pipelineName: string;
  inputSummary: string;
  startedAt: string;
  completedAt: string | null;
  success: boolean | null;
  stages: StageInfo[];
};

type StageInfo = {
  name: string;
  status: string;
  durationMs: number;
  costUsd: number;
  turns: number;
  error?: string;
};

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${s % 60}s`;
}

export function PipelineDetail({ runId }: { runId: string }) {
  const { data: run, loading, error } = useFetch<RunDetail>(
    `/api/pipeline/runs/${runId}`
  );

  if (loading) return <p className="text-zinc-400 dark:text-zinc-500 text-center py-12">Loading...</p>;
  if (error) return <p className="text-red-600 dark:text-red-400 text-center py-12">Error: {error}</p>;
  if (!run) return <p className="text-zinc-400 dark:text-zinc-500 text-center py-12">Run not found</p>;

  const totalCost = run.stages?.reduce((sum, s) => sum + (s.costUsd ?? 0), 0) ?? 0;

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <a
          href="#/pipeline"
          className="text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 text-sm"
        >
          &larr; Back
        </a>
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          {run.pipelineName}
        </h2>
        <StatusBadge
          status={
            run.success === null
              ? "running"
              : run.success
                ? "completed"
                : "failed"
          }
        />
      </div>

      {/* Summary */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg px-4 py-3">
          <p className="text-xs text-zinc-400 dark:text-zinc-500">Input</p>
          <p className="text-sm text-zinc-800 dark:text-zinc-200 mt-1">{run.inputSummary || "-"}</p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg px-4 py-3">
          <p className="text-xs text-zinc-400 dark:text-zinc-500">Started</p>
          <p className="text-sm text-zinc-800 dark:text-zinc-200 mt-1">
            {new Date(run.startedAt).toLocaleString()}
          </p>
        </div>
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg px-4 py-3">
          <p className="text-xs text-zinc-400 dark:text-zinc-500">Total Cost</p>
          <p className="text-sm font-mono text-zinc-800 dark:text-zinc-200 mt-1">${totalCost.toFixed(2)}</p>
        </div>
      </div>

      {/* Stages */}
      <div>
        <h3 className="text-sm font-medium text-zinc-500 dark:text-zinc-400 mb-3">Stages</h3>
        {run.stages && run.stages.length > 0 ? (
          <div className="space-y-2">
            {run.stages.map((stage) => (
              <div
                key={stage.name}
                className="flex items-center justify-between bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono text-sm text-zinc-800 dark:text-zinc-200">
                    {stage.name}
                  </span>
                  <StatusBadge status={stage.status} />
                </div>
                <div className="flex items-center gap-6 text-xs text-zinc-500 dark:text-zinc-400 font-mono">
                  <span>{stage.turns} turns</span>
                  <span>${(stage.costUsd ?? 0).toFixed(2)}</span>
                  <span>{formatDuration(stage.durationMs ?? 0)}</span>
                </div>
                {stage.error && (
                  <span className="text-xs text-red-600 dark:text-red-400 ml-4 truncate max-w-xs">
                    {stage.error}
                  </span>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-zinc-400 dark:text-zinc-500 text-sm">No stage data available</p>
        )}
      </div>
    </div>
  );
}
