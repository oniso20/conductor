import type { AgentSession } from "../types.js";

/**
 * Start a periodic check that aborts the agent if no output is received
 * within the configured timeout.
 *
 * The timer self-cancels after the first stall so that `onStall` and
 * `abort()` are called exactly once, regardless of how long the aborted
 * agent takes to stop.
 */
export function startStallTimer(
  session: AgentSession,
  abortController: AbortController,
  timeoutMs: number,
  onStall?: (session: AgentSession) => void
): Timer {
  const checkInterval = Math.min(timeoutMs / 4, 30_000);

  // Declare before use so the closure can reference it.
  let timer: Timer;
  timer = setInterval(() => {
    // If the signal was already aborted externally, just stop checking.
    if (abortController.signal.aborted) {
      clearInterval(timer);
      return;
    }
    if (Date.now() - session.lastOutputAt > timeoutMs) {
      // Cancel the interval first so this callback never fires again.
      clearInterval(timer);
      session.status = "stalled";
      onStall?.(session);
      abortController.abort();
    }
  }, checkInterval);

  return timer;
}
