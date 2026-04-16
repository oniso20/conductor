import { query } from "@anthropic-ai/claude-agent-sdk";
import type { ResolvedStage, StageResult, McpServer } from "../types.js";
import type { Logger } from "../logging/logger.js";

export async function runAgent(
  stage: ResolvedStage,
  logger: Logger,
  cwd: string,
  globalMcpServers?: Record<string, McpServer>
): Promise<StageResult> {
  const startTime = Date.now();
  const abortController = new AbortController();

  let resultText = "";
  let costUsd: number | undefined;
  let turns: number | undefined;
  let sessionId: string | undefined;

  try {
    for await (const message of query({
      prompt: stage.resolvedPrompt,
      options: {
        abortController,
        cwd: stage.cwd ?? cwd,
        model: stage.model,
        permissionMode: stage.permissionMode,
        allowedTools: stage.tools,
        maxTurns: stage.maxTurns,
        maxBudgetUsd: stage.maxBudgetUsd,
        effort: stage.effort,
        systemPrompt: stage.systemPrompt,
        additionalDirectories: stage.resolvedAdditionalDirs,
        mcpServers: mergeMcpServers(globalMcpServers, stage.mcpServers),
        persistSession: false,
      },
    })) {
      if (message.type === "assistant") {
        const content = message.message?.content;
        if (content) {
          for (const block of content) {
            if ("text" in block) {
              logger.stageOutput(stage.name, block.text);
            }
          }
        }
      } else if (message.type === "result") {
        if (message.subtype === "success") {
          resultText = message.result ?? "";
          costUsd = message.total_cost_usd;
          turns = message.num_turns;
          sessionId = message.session_id;
        } else {
          const reason =
            message.subtype === "error_max_turns"
              ? "Max turns exceeded"
              : message.subtype === "error_max_budget_usd"
                ? "Budget exceeded"
                : message.errors?.join("; ") ?? message.subtype;
          throw new AgentError(stage.name, reason);
        }
      }
    }
  } catch (err) {
    if (err instanceof AgentError) throw err;
    throw new AgentError(
      stage.name,
      err instanceof Error ? err.message : String(err)
    );
  }

  return {
    stageName: stage.name,
    result: resultText,
    costUsd,
    turns,
    durationMs: Date.now() - startTime,
    sessionId,
  };
}

function mergeMcpServers(
  global?: Record<string, McpServer>,
  stage?: Record<string, McpServer>
): Record<string, { type: "stdio"; command: string; args?: string[]; env?: Record<string, string> }> | undefined {
  if (!global && !stage) return undefined;
  const merged = { ...global, ...stage };
  return Object.fromEntries(
    Object.entries(merged).map(([name, config]) => [
      name,
      { type: "stdio" as const, ...config },
    ])
  );
}

export class AgentError extends Error {
  constructor(
    public readonly stageName: string,
    public readonly reason: string
  ) {
    super(`Stage "${stageName}" failed: ${reason}`);
    this.name = "AgentError";
  }
}
