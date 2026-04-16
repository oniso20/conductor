import { executePipeline } from "../../engine/executor.js";
import type { PipelineConfig, StageConfig } from "../../types.js";
import type { ApiContext } from "./routes.js";
import { json } from "./routes.js";

type PromptRequest = {
  prompt: string;
  stages?: StageTemplate[];
  model?: string;
  permissionMode?: string;
  tools?: string[];
  maxTurns?: number;
  maxBudgetUsd?: number;
  cwd?: string;
};

type StageTemplate = {
  name: string;
  prompt: string;
  dependsOn?: string[];
  artifact?: string;
  model?: string;
  maxTurns?: number;
};

// Default pipeline template: plan -> implement -> review
function buildPipelineConfig(body: PromptRequest): PipelineConfig {
  const model = body.model ?? "claude-sonnet-4-6";
  const permissionMode = body.permissionMode ?? "acceptEdits";
  const tools = body.tools ?? ["Read", "Edit", "Write", "Bash", "Glob", "Grep"];
  const maxTurns = body.maxTurns ?? 15;
  const maxBudgetUsd = body.maxBudgetUsd ?? 2.0;

  // If custom stages provided, use them
  if (body.stages && body.stages.length > 0) {
    const stages: StageConfig[] = body.stages.map((s) => ({
      name: s.name,
      prompt: s.prompt,
      dependsOn: s.dependsOn ?? [],
      artifact: s.artifact,
      model: s.model,
      maxTurns: s.maxTurns,
    }));

    return {
      name: "prompt-pipeline",
      defaults: { model, permissionMode: permissionMode as any, tools, maxTurns, maxBudgetUsd },
      stages,
    };
  }

  // Default: plan -> implement -> review
  return {
    name: "prompt-pipeline",
    defaults: { model, permissionMode: permissionMode as any, tools, maxTurns, maxBudgetUsd },
    stages: [
      {
        name: "plan",
        prompt: `Analyze the following request and create a detailed implementation plan. Think through the approach, identify files to modify, and outline the steps.\n\nRequest: {{input}}`,
        dependsOn: [],
        artifact: "planOutput",
        permissionMode: "plan" as any,
        maxTurns: 10,
      },
      {
        name: "implement",
        prompt: `Follow this plan and implement the changes:\n\n{{artifacts.planOutput}}\n\nOriginal request: {{input}}`,
        dependsOn: ["plan"],
        artifact: "implementOutput",
        maxTurns: maxTurns * 2,
      },
      {
        name: "review",
        prompt: `Review the implementation that was just completed. Check for bugs, edge cases, and code quality issues. If you find problems, fix them.\n\nOriginal request: {{input}}\nPlan: {{artifacts.planOutput}}\nImplementation result: {{artifacts.implementOutput}}`,
        dependsOn: ["implement"],
        maxTurns: 10,
      },
    ],
  };
}

export async function handlePromptRequest(
  req: Request,
  context: ApiContext
): Promise<Response> {
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  let body: PromptRequest;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  if (!body.prompt?.trim()) {
    return json({ error: "Missing prompt" }, 400);
  }

  const config = buildPipelineConfig(body);
  const cwd = body.cwd ?? context.cwd;
  const startTime = Date.now();

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();

      function send(event: Record<string, unknown>) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      }

      try {
        const stageNames = config.stages.map((s) => s.name);
        send({
          type: "pipeline",
          name: config.name,
          stages: stageNames,
          message: `Pipeline created: ${stageNames.join(" -> ")}`,
        });

        const result = await executePipeline(config, {
          input: body.prompt,
          dryRun: false,
          concurrency: 4,
          verbose: true,
          cwd,
        });

        // Send per-stage results
        for (const [name, stageResult] of result.stages) {
          send({
            type: "stage",
            name,
            status: "completed",
            result: stageResult.result.slice(0, 2000),
            costUsd: stageResult.costUsd,
            turns: stageResult.turns,
            durationMs: stageResult.durationMs,
          });
        }

        send({
          type: "result",
          success: true,
          totalCostUsd: result.totalCostUsd,
          totalDurationMs: result.totalDurationMs,
          stageCount: result.stages.size,
          durationMs: Date.now() - startTime,
        });
      } catch (err) {
        send({
          type: "result",
          success: false,
          error: err instanceof Error ? err.message : String(err),
          durationMs: Date.now() - startTime,
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
