import type { Issue, AgentSession, WorkflowConfig } from "../types.js";
import { isActive } from "./eligibility.js";

export type ReconcileResult = {
  /** Issue IDs whose agents should be stopped (issue moved to terminal state) */
  toStop: string[];
  /** Issue IDs whose workspaces should be cleaned up */
  toCleanup: string[];
};

/**
 * Reconcile running agent sessions against the current tracker state.
 *
 * Identifies sessions that should be stopped because:
 * - The issue has moved to a terminal state externally
 * - The issue is no longer in the active issues list
 */
export function reconcile(
  activeIssues: Issue[],
  sessions: Map<string, AgentSession>,
  config: WorkflowConfig
): ReconcileResult {
  const activeIssueIds = new Set(activeIssues.map((i) => i.id));
  const terminalStates = new Set(config.tracker.terminalStates);

  const toStop: string[] = [];
  const toCleanup: string[] = [];

  for (const [issueId, session] of sessions) {
    if (!isActive(session)) continue;

    // Check if the issue is still in the active list
    const issue = activeIssues.find((i) => i.id === issueId);

    if (!issue) {
      // Issue disappeared from active list — it may have been moved to a terminal state
      toStop.push(issueId);
      toCleanup.push(issueId);
      continue;
    }

    if (terminalStates.has(issue.state)) {
      // Issue reached a terminal state while the agent was running
      toStop.push(issueId);
      toCleanup.push(issueId);
    }
  }

  return { toStop, toCleanup };
}

/**
 * Check running sessions for stalled agents (no output within timeout).
 * Returns issue IDs of stalled sessions.
 */
export function checkStalls(
  sessions: Map<string, AgentSession>,
  stallTimeoutMs: number
): string[] {
  const now = Date.now();
  const stalled: string[] = [];

  for (const [issueId, session] of sessions) {
    if (session.status !== "running") continue;
    if (now - session.lastOutputAt > stallTimeoutMs) {
      stalled.push(issueId);
    }
  }

  return stalled;
}
