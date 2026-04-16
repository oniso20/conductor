import type { PermissionMode } from "@anthropic-ai/claude-agent-sdk";

// --- Issue Tracker ---

export type IssueState = string;

export type Issue = {
  id: string;
  identifier: string;
  title: string;
  description: string;
  state: IssueState;
  priority: number;
  labels: string[];
  assignee?: string;
  url: string;
  updatedAt: string;
  branchName?: string;
};

export type IssueTracker = {
  name: string;
  fetchActiveIssues(): Promise<Issue[]>;
  getIssue(id: string): Promise<Issue>;
  getIssueState(id: string): Promise<IssueState>;
  transitionIssue(id: string, toState: IssueState): Promise<void>;
  addComment(id: string, body: string): Promise<void>;
};

// --- Workflow Config (from WORKFLOW.md frontmatter) ---

export type McpServerConfig = {
  command: string;
  args?: string[];
  env?: Record<string, string>;
};

export type TrackerConfig = {
  type: "linear" | "github";
  projectId: string;
  activeStates: IssueState[];
  terminalStates: IssueState[];
  apiKey?: string;
};

export type HooksConfig = {
  after_create?: string;
  before_run?: string;
  after_run?: string;
  before_remove?: string;
};

export type AgentConfig = {
  model?: string;
  maxTurns?: number;
  maxBudgetUsd?: number;
  permissionMode?: PermissionMode;
  tools?: string[];
  effort?: "low" | "medium" | "high" | "max";
  systemPrompt?: string;
  mcpServers?: Record<string, McpServerConfig>;
};

export type ConcurrencyConfig = {
  global: number;
  perState?: Record<string, number>;
};

export type RetryPolicy = {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
};

export type StallConfig = {
  timeoutMs: number;
};

export type WorkflowConfig = {
  name: string;
  tracker: TrackerConfig;
  hooks: HooksConfig;
  agent: AgentConfig;
  concurrency: ConcurrencyConfig;
  retry: RetryPolicy;
  stall: StallConfig;
  pollIntervalMs: number;
  workspacesDir: string;
  promptTemplate: string;
};

// --- Runtime State ---

export type SessionStatus =
  | "starting"
  | "running"
  | "waiting"
  | "retrying"
  | "completed"
  | "failed"
  | "stalled";

export type AgentSession = {
  issueId: string;
  issueIdentifier: string;
  issueTitle: string;
  status: SessionStatus;
  sessionId?: string;
  workspacePath: string;
  turnCount: number;
  totalCostUsd: number;
  attempt: number;
  lastOutputAt: number;
  startedAt: number;
  error?: string;
  retryAt?: number;
};

export type ServeOptions = {
  verbose: boolean;
  cwd: string;
};
