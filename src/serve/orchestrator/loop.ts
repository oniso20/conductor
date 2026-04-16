import { resolve } from "node:path";
import type {
  AgentSession,
  Issue,
  WorkflowConfig,
  IssueTracker,
  ServeOptions,
} from "../types.js";
import { WorkspaceManager } from "../workspace/manager.js";
import { runTurn, AgentRunError } from "../agent/session.js";
import { getEligibleIssues } from "./eligibility.js";
import { reconcile, checkStalls } from "./reconciler.js";
import { Dashboard } from "../dashboard/display.js";
import type { Broadcaster } from "../../ui/ws/broadcaster.js";

export class Orchestrator {
  private sessions = new Map<string, AgentSession>();
  private running = false;
  private workspaceManager: WorkspaceManager;
  private dashboard: Dashboard;

  /** Abort controllers for active agent runs, keyed by issue ID */
  private abortControllers = new Map<string, AbortController>();

  /** Active agent promises for tracking completion */
  private agentPromises = new Map<string, Promise<void>>();

  constructor(
    private config: WorkflowConfig,
    private tracker: IssueTracker,
    private options: ServeOptions
  ) {
    this.workspaceManager = new WorkspaceManager(
      resolve(options.cwd, config.workspacesDir)
    );
    this.dashboard = new Dashboard(config.name, tracker.name, config);
  }

  /** Expose sessions for the UI server */
  getSessions(): Map<string, AgentSession> {
    return this.sessions;
  }

  /** Expose dashboard for broadcaster injection */
  getDashboard(): Dashboard {
    return this.dashboard;
  }

  setBroadcaster(broadcaster: Broadcaster): void {
    this.dashboard.setBroadcaster(broadcaster);
  }

  async start(): Promise<void> {
    this.running = true;
    this.workspaceManager.ensureBaseDir();

    this.dashboard.log(`Starting conductor serve: ${this.config.name}`);
    this.dashboard.log(`Tracker: ${this.tracker.name} (project: ${this.config.tracker.projectId})`);
    this.dashboard.log(`Polling every ${this.config.pollIntervalMs / 1000}s, concurrency: ${this.config.concurrency.global}`);
    this.dashboard.log("");

    while (this.running) {
      try {
        await this.tick();
      } catch (err) {
        this.dashboard.log(
          `Poll error: ${err instanceof Error ? err.message : String(err)}`
        );
      }

      if (this.running) {
        await Bun.sleep(this.config.pollIntervalMs);
      }
    }
  }

  async shutdown(): Promise<void> {
    this.dashboard.log("Shutting down...");
    this.running = false;

    // Abort all running agents
    for (const [issueId, controller] of this.abortControllers) {
      this.dashboard.log(`Stopping agent for ${issueId}`);
      controller.abort();
    }

    // Wait for all agent promises to settle
    const pending = [...this.agentPromises.values()];
    if (pending.length > 0) {
      this.dashboard.log(`Waiting for ${pending.length} agent(s) to stop...`);
      await Promise.allSettled(pending);
    }

    this.dashboard.log("Shutdown complete.");
  }

  reloadConfig(config: WorkflowConfig): void {
    this.config = config;
    this.workspaceManager = new WorkspaceManager(
      resolve(this.options.cwd, config.workspacesDir)
    );
    this.dashboard.updateConfig(config);
    this.dashboard.log("WORKFLOW.md reloaded");
  }

  private async tick(): Promise<void> {
    // 1. Fetch active issues from tracker
    const issues = await this.tracker.fetchActiveIssues();
    this.dashboard.updateIssueCount(issues.length);

    // 2. Reconcile: stop agents for issues that moved to terminal states
    const { toStop, toCleanup } = reconcile(issues, this.sessions, this.config);
    for (const issueId of toStop) {
      await this.stopAgent(issueId, "Issue moved to terminal state");
    }
    for (const issueId of toCleanup) {
      const session = this.sessions.get(issueId);
      if (session) {
        const issue = await this.safeGetIssue(issueId);
        if (issue) {
          await this.cleanupWorkspace(session, issue);
        }
      }
    }

    // 3. Check for stalled agents
    const stalled = checkStalls(this.sessions, this.config.stall.timeoutMs);
    for (const issueId of stalled) {
      const session = this.sessions.get(issueId);
      if (session) {
        this.dashboard.log(`Stall detected: ${session.issueIdentifier} (no output for ${this.config.stall.timeoutMs / 1000}s)`);
        await this.stopAgent(issueId, "Stall detected");
        // Schedule a retry
        this.scheduleRetry(issueId);
      }
    }

    // 4. Determine eligible issues and dispatch
    const eligible = getEligibleIssues(issues, this.sessions, this.config.concurrency);
    for (const issue of eligible) {
      this.dispatch(issue);
    }

    // 5. Update dashboard
    this.dashboard.render(this.sessions);
  }

  private dispatch(issue: Issue): void {
    const session: AgentSession = {
      issueId: issue.id,
      issueIdentifier: issue.identifier,
      issueTitle: issue.title,
      status: "starting",
      workspacePath: this.workspaceManager.getPath(issue),
      turnCount: 0,
      totalCostUsd: 0,
      attempt: 1,
      lastOutputAt: Date.now(),
      startedAt: Date.now(),
    };

    this.sessions.set(issue.id, session);

    // Fire-and-forget: agent runs as a background async task
    const promise = this.runAgentLoop(session, issue);
    this.agentPromises.set(issue.id, promise);
    promise.finally(() => {
      this.agentPromises.delete(issue.id);
      this.abortControllers.delete(issue.id);
    });
  }

  private async runAgentLoop(session: AgentSession, issue: Issue): Promise<void> {
    try {
      // Create workspace if it doesn't exist
      if (!this.workspaceManager.exists(issue)) {
        this.dashboard.log(`Creating workspace for ${issue.identifier}`);
        await this.workspaceManager.create(issue, this.config.hooks);
      }

      session.status = "running";
      this.dashboard.render(this.sessions);

      // Multi-turn loop: keep running turns until issue reaches terminal state
      const maxTurns = this.config.agent.maxTurns ?? 10;

      while (session.turnCount < maxTurns && this.running) {
        // Run before_run hook
        await this.workspaceManager.beforeRun(session.workspacePath, issue, this.config.hooks);

        this.dashboard.log(`${issue.identifier}: starting turn ${session.turnCount + 1}`);

        const result = await runTurn(session, this.config.agent, this.config.stall, this.config.promptTemplate, issue, {
          verbose: this.options.verbose,
          onOutput: (text) => {
            if (this.options.verbose) {
              for (const line of text.split("\n")) {
                this.dashboard.log(`  [${issue.identifier}] ${line}`);
              }
            }
          },
          onStall: (s) => {
            this.dashboard.log(`Stall detected during turn: ${s.issueIdentifier}`);
          },
        });

        session.sessionId = result.sessionId;
        session.turnCount++;
        session.totalCostUsd += result.costUsd;

        // Run after_run hook
        await this.workspaceManager.afterRun(session.workspacePath, issue, this.config.hooks);

        this.dashboard.render(this.sessions);

        // Check if issue has moved to a terminal state
        const currentState = await this.tracker.getIssueState(issue.id);
        if (this.config.tracker.terminalStates.includes(currentState)) {
          this.dashboard.log(`${issue.identifier}: reached terminal state "${currentState}"`);
          session.status = "completed";
          break;
        }

        // Brief pause between turns
        session.status = "waiting";
        this.dashboard.render(this.sessions);
        await Bun.sleep(1000);
        session.status = "running";
      }

      if (session.status !== "completed") {
        session.status = "completed";
        this.dashboard.log(`${issue.identifier}: completed after ${session.turnCount} turns`);
      }
    } catch (err) {
      if (session.status === "stalled") {
        // Already handled by stall detection
        return;
      }

      const message = err instanceof Error ? err.message : String(err);
      session.status = "failed";
      session.error = message;
      this.dashboard.log(`${issue.identifier}: failed — ${message}`);

      // Schedule retry if under max attempts
      if (session.attempt < this.config.retry.maxAttempts) {
        this.scheduleRetry(issue.id);
      }
    }
  }

  private scheduleRetry(issueId: string): void {
    const session = this.sessions.get(issueId);
    if (!session) return;

    const attempt = session.attempt;
    if (attempt >= this.config.retry.maxAttempts) {
      this.dashboard.log(`${session.issueIdentifier}: max retry attempts (${this.config.retry.maxAttempts}) reached`);
      return;
    }

    const delay = Math.min(
      this.config.retry.baseDelayMs * Math.pow(2, attempt - 1),
      this.config.retry.maxDelayMs
    );

    this.dashboard.log(`${session.issueIdentifier}: retrying in ${delay / 1000}s (attempt ${attempt + 1}/${this.config.retry.maxAttempts})`);

    session.status = "retrying";
    session.retryAt = Date.now() + delay;
    this.dashboard.render(this.sessions);

    setTimeout(async () => {
      if (!this.running) return;

      const issue = await this.safeGetIssue(issueId);
      if (!issue) return;

      // Check if still in an active state
      if (this.config.tracker.terminalStates.includes(issue.state)) {
        session.status = "completed";
        return;
      }

      // Reset session for retry
      session.status = "starting";
      session.attempt = attempt + 1;
      session.error = undefined;
      session.turnCount = 0;
      session.sessionId = undefined;
      session.startedAt = Date.now();
      session.lastOutputAt = Date.now();

      const promise = this.runAgentLoop(session, issue);
      this.agentPromises.set(issueId, promise);
      promise.finally(() => {
        this.agentPromises.delete(issueId);
      });
    }, delay);
  }

  private async stopAgent(issueId: string, reason: string): Promise<void> {
    const session = this.sessions.get(issueId);
    if (!session) return;

    const controller = this.abortControllers.get(issueId);
    if (controller) {
      controller.abort();
    }

    this.dashboard.log(`Stopped ${session.issueIdentifier}: ${reason}`);
    session.status = "completed";
  }

  private async cleanupWorkspace(session: AgentSession, issue: Issue): Promise<void> {
    try {
      await this.workspaceManager.remove(session.workspacePath, issue, this.config.hooks);
      this.dashboard.log(`Cleaned up workspace for ${session.issueIdentifier}`);
    } catch (err) {
      this.dashboard.log(
        `Failed to clean workspace for ${session.issueIdentifier}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  private async safeGetIssue(issueId: string): Promise<Issue | null> {
    try {
      return await this.tracker.getIssue(issueId);
    } catch {
      return null;
    }
  }
}
