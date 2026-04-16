import type { PermissionMode } from "@anthropic-ai/claude-agent-sdk";

export type StageStatus = "pending" | "running" | "done" | "failed" | "skipped";

export type RetryConfig = {
  maxAttempts: number;
  backoffMs: number;
};

export type McpServer = {
  command: string;
  args?: string[];
  env?: Record<string, string>;
};

export type StageConfig = {
  name: string;
  prompt: string;
  dependsOn: string[];
  artifact?: string;
  model?: string;
  permissionMode?: PermissionMode;
  tools?: string[];
  maxTurns?: number;
  maxBudgetUsd?: number;
  worktree?: boolean;
  retry?: RetryConfig;
  systemPrompt?: string;
  cwd?: string;
  effort?: "low" | "medium" | "high" | "max";
  mcpServers?: Record<string, McpServer>;
  skill?: string;
  dir?: string;
  additionalDirs?: string[];
};

export type PipelineDefaults = Omit<
  StageConfig,
  "name" | "dependsOn" | "artifact" | "prompt"
>;

export type PipelineGlobalMcp = Record<string, McpServer>;

export type MemoryPipelineConfig = {
  enabled?: boolean;
  extraction?: "raw" | "llm";
  maxInjectTokens?: number;
};

export type PipelineConfig = {
  name: string;
  dirs?: Record<string, string>;
  defaults?: Partial<PipelineDefaults>;
  mcpServers?: PipelineGlobalMcp;
  memory?: MemoryPipelineConfig;
  stages: StageConfig[];
};

export type ResolvedStage = Required<
  Pick<StageConfig, "name" | "prompt" | "dependsOn">
> &
  Omit<StageConfig, "name" | "prompt" | "dependsOn"> & {
    resolvedPrompt: string;
    resolvedAdditionalDirs?: string[];
  };

export type StageResult = {
  stageName: string;
  result: string;
  costUsd?: number;
  turns?: number;
  durationMs: number;
  sessionId?: string;
};

export type PipelineResult = {
  name: string;
  stages: Map<string, StageResult>;
  totalCostUsd: number;
  totalDurationMs: number;
  success: boolean;
};

export type RunOptions = {
  input?: string;
  dryRun: boolean;
  concurrency: number;
  verbose: boolean;
  cwd: string;
  budgetUsd?: number;
};
