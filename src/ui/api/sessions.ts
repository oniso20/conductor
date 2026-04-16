import type { ApiContext } from "./routes.js";
import { json } from "./routes.js";

export function handleSessionsRequest(
  url: URL,
  req: Request,
  context: ApiContext
): Response {
  const path = url.pathname;

  // GET /api/sessions — list all sessions
  if (path === "/api/sessions" && req.method === "GET") {
    const status = url.searchParams.get("status");
    let sessions = [...context.sessions.values()];
    if (status) {
      sessions = sessions.filter((s) => s.status === status);
    }
    return json(sessions);
  }

  // POST /api/sessions/:id/stop — abort a running session
  if (path.match(/^\/api\/sessions\/[^/]+\/stop$/) && req.method === "POST") {
    const sessionId = path.split("/")[3];
    const session = context.sessions.get(sessionId);
    if (!session) {
      return json({ error: "Session not found" }, 404);
    }
    if (session.status !== "running" && session.status !== "starting" && session.status !== "waiting") {
      return json({ error: "Session is not running" }, 400);
    }
    // Abort via abort controller if available
    const controller = context.abortControllers?.get(sessionId);
    if (controller) {
      controller.abort();
      session.status = "failed";
      session.error = "Manually stopped";
      return json({ message: "Session stopped", sessionId });
    }
    return json({ error: "Cannot stop session — no abort controller" }, 500);
  }

  // POST /api/sessions/:id/retry — retry a failed session
  if (path.match(/^\/api\/sessions\/[^/]+\/retry$/) && req.method === "POST") {
    const sessionId = path.split("/")[3];
    const session = context.sessions.get(sessionId);
    if (!session) {
      return json({ error: "Session not found" }, 404);
    }
    if (session.status !== "failed" && session.status !== "stalled") {
      return json({ error: "Session is not in a failed state" }, 400);
    }
    session.status = "retrying";
    session.error = undefined;
    session.attempt += 1;
    return json({ message: "Retry requested", sessionId });
  }

  // GET /api/sessions/:id — single session detail
  if (path.match(/^\/api\/sessions\/[^/]+$/) && req.method === "GET") {
    const sessionId = path.split("/")[3];
    const session = context.sessions.get(sessionId);
    if (!session) {
      return json({ error: "Session not found" }, 404);
    }
    return json(session);
  }

  return json({ error: "Not found" }, 404);
}
