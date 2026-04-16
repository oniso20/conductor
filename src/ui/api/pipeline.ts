import type { ApiContext } from "./routes.js";
import { json } from "./routes.js";

export function handlePipelineRequest(
  url: URL,
  _req: Request,
  context: ApiContext
): Response {
  if (!context.memoryStore) {
    return json({ error: "Memory store not available" }, 503);
  }

  const store = context.memoryStore;
  const path = url.pathname;

  // GET /api/pipeline/runs/:id
  const detailMatch = path.match(/^\/api\/pipeline\/runs\/(\d+)$/);
  if (detailMatch) {
    const id = parseInt(detailMatch[1], 10);
    const run = store.getRun(id);
    if (!run) return json({ error: "Run not found" }, 404);

    const durationMs =
      run.completed_at
        ? new Date(run.completed_at).getTime() - new Date(run.started_at).getTime()
        : null;

    const stageRows = store.getStageResults(id);
    const stages = stageRows.map((s) => ({
      name: s.stage_name,
      status: s.status,
      costUsd: s.cost_usd ?? 0,
      turns: s.turns ?? 0,
      durationMs: s.duration_ms ?? 0,
      error: s.error ?? undefined,
    }));

    return json({
      id: run.id,
      pipelineName: run.pipeline_name,
      inputSummary: run.input_summary,
      startedAt: run.started_at,
      completedAt: run.completed_at,
      success: run.success === null ? null : run.success === 1,
      durationMs,
      stages,
    });
  }

  // GET /api/pipeline/runs
  if (path === "/api/pipeline/runs") {
    const limit = parseInt(url.searchParams.get("limit") ?? "50", 10);
    const runs = store.listRuns(limit);

    return json(
      runs.map((run) => {
        const durationMs =
          run.completed_at
            ? new Date(run.completed_at).getTime() - new Date(run.started_at).getTime()
            : null;

        const stageRows = store.getStageResults(run.id);
        const totalCost = stageRows.reduce((sum, s) => sum + (s.cost_usd ?? 0), 0);

        return {
          id: run.id,
          pipelineName: run.pipeline_name,
          inputSummary: run.input_summary,
          startedAt: run.started_at,
          completedAt: run.completed_at,
          success: run.success === null ? null : run.success === 1,
          durationMs,
          totalCost,
          stageCount: stageRows.length,
        };
      })
    );
  }

  return json({ error: "Not found" }, 404);
}
