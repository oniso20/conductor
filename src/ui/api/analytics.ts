import type { ApiContext } from "./routes.js";
import { json } from "./routes.js";

export async function handleAnalyticsRequest(
  url: URL,
  _req: Request,
  context: ApiContext
): Promise<Response> {
  const path = url.pathname;

  // GET /api/analytics/summary
  if (path === "/api/analytics/summary") {
    const sessions = [...context.sessions.values()];
    const completed = sessions.filter((s) => s.status === "completed");
    const failed = sessions.filter((s) => s.status === "failed");
    const running = sessions.filter((s) => s.status === "running" || s.status === "starting" || s.status === "waiting");
    const totalCost = sessions.reduce((sum, s) => sum + s.totalCostUsd, 0);
    const totalTurns = sessions.reduce((sum, s) => sum + s.turnCount, 0);
    const successRate = completed.length + failed.length > 0
      ? completed.length / (completed.length + failed.length)
      : 0;

    return json({
      totalSessions: sessions.length,
      running: running.length,
      completed: completed.length,
      failed: failed.length,
      totalCost,
      totalTurns,
      successRate,
      avgCost: sessions.length > 0 ? totalCost / sessions.length : 0,
      avgTurns: sessions.length > 0 ? totalTurns / sessions.length : 0,
    });
  }

  // GET /api/analytics/costs?days=14
  if (path === "/api/analytics/costs") {
    const days = parseInt(url.searchParams.get("days") ?? "14", 10);
    const sessions = [...context.sessions.values()];
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    const recent = sessions.filter((s) => s.startedAt > cutoff);

    // Bucket by day
    const buckets: Record<string, number> = {};
    for (let i = 0; i < days; i++) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
      buckets[d.toISOString().split("T")[0]] = 0;
    }
    for (const s of recent) {
      const day = new Date(s.startedAt).toISOString().split("T")[0];
      if (buckets[day] !== undefined) {
        buckets[day] += s.totalCostUsd;
      }
    }

    return json(
      Object.entries(buckets)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, cost]) => ({ date, cost }))
    );
  }

  return json({ error: "Not found" }, 404);
}
