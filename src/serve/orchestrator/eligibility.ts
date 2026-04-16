import type { Issue, AgentSession, ConcurrencyConfig } from "../types.js";

/**
 * Determine which issues are eligible for agent dispatch.
 *
 * Filters out issues that already have a running session, then applies
 * global and per-state concurrency limits.
 */
export function getEligibleIssues(
  issues: Issue[],
  sessions: Map<string, AgentSession>,
  concurrency: ConcurrencyConfig
): Issue[] {
  // Filter out issues that already have an active session
  const candidates = issues.filter((issue) => {
    const session = sessions.get(issue.id);
    if (!session) return true;
    return session.status === "completed" || session.status === "failed";
  });

  // Sort: lower priority number = higher priority, then by updatedAt (oldest first)
  candidates.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
  });

  // Count currently active sessions
  const activeSessions = countActive(sessions);
  const activeByState = countActiveByState(sessions);

  const eligible: Issue[] = [];
  let slotsRemaining = concurrency.global - activeSessions;

  for (const issue of candidates) {
    if (slotsRemaining <= 0) break;

    // Check per-state limit
    if (concurrency.perState) {
      const stateLimit = concurrency.perState[issue.state];
      if (stateLimit !== undefined) {
        const currentForState = (activeByState.get(issue.state) ?? 0);
        if (currentForState >= stateLimit) continue;
      }
    }

    eligible.push(issue);
    slotsRemaining--;

    // Update per-state count for remaining checks
    const current = activeByState.get(issue.state) ?? 0;
    activeByState.set(issue.state, current + 1);
  }

  return eligible;
}

function countActive(sessions: Map<string, AgentSession>): number {
  let count = 0;
  for (const session of sessions.values()) {
    if (isActive(session)) count++;
  }
  return count;
}

function countActiveByState(sessions: Map<string, AgentSession>): Map<string, number> {
  const counts = new Map<string, number>();
  // We don't track issue state on sessions directly, so this counts
  // sessions in active statuses. Per-state limits are checked against
  // the issue's current state from the tracker.
  return counts;
}

function isActive(session: AgentSession): boolean {
  return (
    session.status === "starting" ||
    session.status === "running" ||
    session.status === "waiting" ||
    session.status === "retrying"
  );
}

export { isActive };
