import type { AgentSession, SessionStatus, WorkflowConfig } from "../types.js";
import type { Broadcaster } from "../../ui/ws/broadcaster.js";

const STATUS_COLORS: Record<SessionStatus, string> = {
  starting: "\x1b[33m",
  running: "\x1b[33m",
  waiting: "\x1b[36m",
  retrying: "\x1b[35m",
  completed: "\x1b[32m",
  failed: "\x1b[31m",
  stalled: "\x1b[31m",
};
const RESET = "\x1b[0m";
const DIM = "\x1b[90m";
const BOLD = "\x1b[1m";

export class Dashboard {
  private startedAt = Date.now();
  private lineCount = 0;
  private issueCount = 0;
  private logLines: string[] = [];
  private maxLogLines = 10;
  private broadcaster: Broadcaster | null = null;

  constructor(
    private name: string,
    private trackerName: string,
    private config: WorkflowConfig
  ) {}

  setBroadcaster(broadcaster: Broadcaster): void {
    this.broadcaster = broadcaster;
  }

  updateConfig(config: WorkflowConfig): void {
    this.config = config;
  }

  updateIssueCount(count: number): void {
    this.issueCount = count;
  }

  log(message: string): void {
    const timestamp = new Date().toLocaleTimeString();
    this.logLines.push(`${DIM}${timestamp}${RESET} ${message}`);
    if (this.logLines.length > this.maxLogLines) {
      this.logLines.shift();
    }
    this.broadcaster?.broadcastLog(message);
  }

  render(sessions: Map<string, AgentSession>): void {
    // Clear previous output
    if (this.lineCount > 0) {
      process.stderr.write(`\x1b[${this.lineCount}A\x1b[0J`);
    }

    const lines: string[] = [];
    const uptime = formatDuration(Date.now() - this.startedAt);

    // Header
    lines.push("");
    lines.push(`  ${BOLD}Conductor Serve${RESET}  ${DIM}${this.name}${RESET}`);
    lines.push(`  ${DIM}Tracker: ${this.trackerName}  |  Polling: ${this.config.pollIntervalMs / 1000}s  |  Uptime: ${uptime}${RESET}`);
    lines.push(`  ${DIM}${"─".repeat(66)}${RESET}`);

    // Session table
    if (sessions.size === 0) {
      lines.push(`  ${DIM}No active sessions. Watching for issues...${RESET}`);
    } else {
      // Header row
      lines.push(
        `  ${"Issue".padEnd(16)} ${"State".padEnd(12)} ${"Status".padEnd(10)} ${"Turn".padEnd(6)} ${"Cost".padEnd(10)} ${"Duration".padEnd(10)}`
      );
      lines.push(`  ${DIM}${"─".repeat(66)}${RESET}`);

      // Sort: active first, then by start time
      const sorted = [...sessions.values()].sort((a, b) => {
        const aActive = isActiveStatus(a.status) ? 0 : 1;
        const bActive = isActiveStatus(b.status) ? 0 : 1;
        if (aActive !== bActive) return aActive - bActive;
        return b.startedAt - a.startedAt;
      });

      for (const session of sorted) {
        const color = STATUS_COLORS[session.status];
        const id = session.issueIdentifier.padEnd(16);
        const state = (session.status === "running" ? "working" : session.status).padEnd(12);
        const statusStr = `${color}${state}${RESET}`;
        const turn = String(session.turnCount).padEnd(6);
        const cost = `$${session.totalCostUsd.toFixed(2)}`.padEnd(10);
        const duration = formatDuration(Date.now() - session.startedAt).padEnd(10);
        const error = session.error ? ` ${DIM}${session.error.slice(0, 40)}${RESET}` : "";

        lines.push(`  ${id} ${statusStr} ${turn} ${cost} ${duration}${error}`);
      }
    }

    // Summary line
    const active = [...sessions.values()].filter((s) => isActiveStatus(s.status)).length;
    const totalCost = [...sessions.values()].reduce((sum, s) => sum + s.totalCostUsd, 0);
    const processed = [...sessions.values()].filter((s) => s.status === "completed").length;

    lines.push(`  ${DIM}${"─".repeat(66)}${RESET}`);
    lines.push(
      `  Active: ${active}/${this.config.concurrency.global}    ` +
      `Total cost: $${totalCost.toFixed(2)}    ` +
      `Processed: ${processed}    ` +
      `Tracked: ${this.issueCount}`
    );

    // Log output
    if (this.logLines.length > 0) {
      lines.push("");
      for (const line of this.logLines) {
        lines.push(`  ${line}`);
      }
    }

    lines.push("");

    const output = lines.join("\n") + "\n";
    process.stderr.write(output);
    this.lineCount = lines.length + 1;

    // Push to WebSocket clients
    this.broadcaster?.broadcastSessions(sessions);
  }
}

function isActiveStatus(status: SessionStatus): boolean {
  return status === "starting" || status === "running" || status === "waiting" || status === "retrying";
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}
