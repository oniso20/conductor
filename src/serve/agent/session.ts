import { query } from "@anthropic-ai/claude-agent-sdk";
import type { AgentSession, AgentConfig, McpServerConfig, Issue, StallConfig } from "../types.js";
import { renderPrompt } from "../workflow/parser.js";
import { startStallTimer } from "./stall-detector.js";

export type TurnResult = {
  sessionId: string;
  result: string;
  costUsd: number;
  turns: number;
};

export async function runTurn(
  session: AgentSession,
  agentConfig: AgentConfig,
  stallConfig: StallConfig,
  promptTemplate: string,
  issue: Issue,
  options: {
    verbose?: boolean;
    onOutput?: (text: string) => void;
    onStall?: (session: AgentSession) => void;
  } = {}
): Promise<TurnResult> {
  const isFirstTurn = session.turnCount === 0;

  const prompt = isFirstTurn
    ? renderPrompt(promptTemplate, issue)
    : buildFollowUpPrompt(issue);

  const abortController = new AbortController();
  session.lastOutputAt = Date.now();

  const stallTimer = startStallTimer(
    session,
    abortController,
    stallConfig.timeoutMs,
    options.onStall
  );

  let resultText = "";
  let costUsd = 0;
  let turns = 0;
  let sessionId = "";

  try {
    for await (const message of query({
      prompt,
      options: {
        abortController,
        cwd: session.workspacePath,
        model: agentConfig.model,
        permissionMode: agentConfig.permissionMode,
        allowedTools: agentConfig.tools,
        maxTurns: agentConfig.maxTurns,
        maxBudgetUsd: agentConfig.maxBudgetUsd,
        effort: agentConfig.effort,
        systemPrompt: agentConfig.systemPrompt,
        mcpServers: formatMcpServers(agentConfig.mcpServers),
        persistSession: true,
        resume: isFirstTurn ? undefined : session.sessionId,
      },
    })) {
      if (message.type === "assistant") {
        session.lastOutputAt = Date.now();
        const content = message.message?.content;
        if (content) {
          for (const block of content) {
            if ("text" in block) {
              options.onOutput?.(block.text);
            }
          }
        }
      } else if (message.type === "result") {
        sessionId = message.session_id;
        if (message.subtype === "success") {
          resultText = message.result ?? "";
          costUsd = message.total_cost_usd;
          turns = message.num_turns;
        } else {
          const reason =
            message.subtype === "error_max_turns"
              ? "Max turns exceeded"
              : message.subtype === "error_max_budget_usd"
                ? "Budget exceeded"
                : message.errors?.join("; ") ?? message.subtype;
          throw new AgentRunError(session.issueIdentifier, reason);
        }
      }
    }
  } finally {
    clearInterval(stallTimer);
  }

  return { sessionId, result: resultText, costUsd, turns };
}

function buildFollowUpPrompt(issue: Issue): string {
  return [
    `The issue ${issue.identifier} is still in state "${issue.state}".`,
    `Continue working on: ${issue.title}`,
    "",
    "Check what you've done so far and continue making progress.",
    "If you believe the work is complete, say so clearly.",
  ].join("\n");
}

function formatMcpServers(
  servers?: Record<string, McpServerConfig>
): Record<string, { type: "stdio"; command: string; args?: string[]; env?: Record<string, string> }> | undefined {
  if (!servers) return undefined;
  return Object.fromEntries(
    Object.entries(servers).map(([name, config]) => [
      name,
      { type: "stdio" as const, ...config },
    ])
  );
}

export class AgentRunError extends Error {
  constructor(
    public readonly issueIdentifier: string,
    public readonly reason: string
  ) {
    super(`Agent for ${issueIdentifier} failed: ${reason}`);
    this.name = "AgentRunError";
  }
}
