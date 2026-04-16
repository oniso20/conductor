import type { MemoryStore } from "../../memory/store.js";
import type { AgentSession, IssueTracker } from "../../serve/types.js";
import { handleMemoryRequest } from "./memory.js";
import { handlePipelineRequest } from "./pipeline.js";
import { handleWorkflowRequest } from "./workflow.js";
import { handleSessionsRequest } from "./sessions.js";
import { handleExecuteRequest } from "./execute.js";
import { handleIssuesRequest } from "./issues.js";
import { handleAnalyticsRequest } from "./analytics.js";
import { handlePromptRequest } from "./prompt.js";

export type ApiContext = {
  memoryStore: MemoryStore | null;
  sessions: Map<string, AgentSession>;
  workflowPath: string | null;
  cwd: string;
  tracker?: IssueTracker | null;
  abortControllers?: Map<string, AbortController>;
};

export async function handleApi(
  url: URL,
  req: Request,
  context: ApiContext
): Promise<Response> {
  const path = url.pathname;

  try {
    // Prompt (manual runs)
    if (path === "/api/prompt") {
      return handlePromptRequest(req, context);
    }

    // Sessions (including detail, stop, retry)
    if (path.startsWith("/api/sessions")) {
      return handleSessionsRequest(url, req, context);
    }

    // Issues
    if (path.startsWith("/api/issues")) {
      return handleIssuesRequest(url, req, context);
    }

    // Analytics
    if (path.startsWith("/api/analytics")) {
      return handleAnalyticsRequest(url, req, context);
    }

    // Memory
    if (path.startsWith("/api/memory")) {
      return handleMemoryRequest(url, req, context);
    }

    // Pipeline execute
    if (path === "/api/pipeline/execute") {
      return handleExecuteRequest(req, context);
    }

    // Pipeline
    if (path.startsWith("/api/pipeline")) {
      return handlePipelineRequest(url, req, context);
    }

    // Workflow
    if (path.startsWith("/api/workflow")) {
      return handleWorkflowRequest(url, req, context);
    }

    return json({ error: "Not found" }, 404);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: message }, 500);
  }
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
