import { existsSync } from "node:fs";
import type { ApiContext } from "./routes.js";
import { json } from "./routes.js";
import { parseWorkflow } from "../../serve/workflow/parser.js";

export async function handleWorkflowRequest(
  url: URL,
  req: Request,
  context: ApiContext
): Promise<Response> {
  const path = url.pathname;
  const workflowPath = context.workflowPath;

  // POST /api/workflow/validate
  if (path === "/api/workflow/validate" && req.method === "POST") {
    const content = await req.text();
    try {
      const config = parseWorkflow(content);
      return json({
        valid: true,
        config: {
          name: config.name,
          tracker: config.tracker,
          concurrency: config.concurrency,
          pollIntervalMs: config.pollIntervalMs,
        },
      });
    } catch (err) {
      return json({
        valid: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  if (!workflowPath) {
    return json({ error: "No workflow file configured" }, 404);
  }

  // GET /api/workflow
  if (path === "/api/workflow" && req.method === "GET") {
    if (!existsSync(workflowPath)) {
      return new Response("", { status: 404 });
    }
    const content = await Bun.file(workflowPath).text();
    return new Response(content, {
      headers: {
        "Content-Type": "text/plain",
        "Access-Control-Allow-Origin": "*",
      },
    });
  }

  // PUT /api/workflow
  if (path === "/api/workflow" && req.method === "PUT") {
    const content = await req.text();

    // Validate before saving
    try {
      parseWorkflow(content);
    } catch (err) {
      return json(
        { error: err instanceof Error ? err.message : String(err) },
        400
      );
    }

    await Bun.write(workflowPath, content);
    return json({ saved: true });
  }

  return json({ error: "Not found" }, 404);
}
