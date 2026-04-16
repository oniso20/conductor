import type { ApiContext } from "./routes.js";
import { json } from "./routes.js";

export async function handleIssuesRequest(
  url: URL,
  req: Request,
  context: ApiContext
): Promise<Response> {
  const path = url.pathname;

  // GET /api/issues — list issues from tracker
  if (path === "/api/issues" && req.method === "GET") {
    if (!context.tracker) {
      return json({ error: "No issue tracker configured. Set up WORKFLOW.md with a tracker section." }, 404);
    }
    try {
      const issues = await context.tracker.fetchActiveIssues();
      // Annotate with agent session status
      const annotated = issues.map((issue) => {
        const session = context.sessions.get(issue.id);
        return {
          ...issue,
          agentStatus: session?.status ?? null,
          agentSessionId: session?.sessionId ?? null,
        };
      });
      return json(annotated);
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : String(err) }, 500);
    }
  }

  // POST /api/issues/:id/dispatch — manually dispatch agent
  if (path.match(/^\/api\/issues\/[^/]+\/dispatch$/) && req.method === "POST") {
    if (!context.tracker) {
      return json({ error: "No issue tracker configured" }, 404);
    }
    const issueId = path.split("/")[3];
    // Check if already has an active session
    const existing = context.sessions.get(issueId);
    if (existing && (existing.status === "running" || existing.status === "starting")) {
      return json({ error: "Issue already has an active agent session" }, 409);
    }
    return json({ message: "Dispatch requested", issueId });
  }

  return json({ error: "Not found" }, 404);
}
