import type { StageStatus, StageResult } from "../types.js";

type StageState = {
  name: string;
  status: StageStatus;
  startedAt?: number;
  durationMs?: number;
  costUsd?: number;
  turns?: number;
  error?: string;
};

export class Logger {
  private stages = new Map<string, StageState>();
  private verbose: boolean;
  private lineCount = 0;

  constructor(stageNames: string[], verbose = false) {
    this.verbose = verbose;
    for (const name of stageNames) {
      this.stages.set(name, { name, status: "pending" });
    }
  }

  stageStarted(name: string): void {
    const stage = this.stages.get(name);
    if (stage) {
      stage.status = "running";
      stage.startedAt = Date.now();
    }
    this.render();
  }

  stageDone(name: string, result: StageResult): void {
    const stage = this.stages.get(name);
    if (stage) {
      stage.status = "done";
      stage.durationMs = result.durationMs;
      stage.costUsd = result.costUsd;
      stage.turns = result.turns;
    }
    this.render();
  }

  stageFailed(name: string, error: string): void {
    const stage = this.stages.get(name);
    if (stage) {
      stage.status = "failed";
      stage.error = error;
      if (stage.startedAt) {
        stage.durationMs = Date.now() - stage.startedAt;
      }
    }
    this.render();
  }

  stageOutput(name: string, text: string): void {
    if (this.verbose) {
      for (const line of text.split("\n")) {
        process.stderr.write(`  [${name}] ${line}\n`);
      }
    }
  }

  private render(): void {
    // Clear previous lines
    if (this.lineCount > 0) {
      process.stderr.write(`\x1b[${this.lineCount}A\x1b[0J`);
    }

    const lines: string[] = [];
    for (const [, stage] of this.stages) {
      const status = this.formatStatus(stage.status);
      const time = stage.durationMs ? this.formatDuration(stage.durationMs) :
                   stage.startedAt ? this.formatDuration(Date.now() - stage.startedAt) : "";
      const cost = stage.costUsd !== undefined ? `$${stage.costUsd.toFixed(2)}` : "";
      const turns = stage.turns !== undefined ? `${stage.turns} turns` : "";
      const error = stage.error ? ` - ${stage.error}` : "";

      const parts = [status, time, cost, turns].filter(Boolean).join("  ");
      lines.push(`  [${stage.name}]  ${parts}${error}`);
    }

    const output = lines.join("\n") + "\n";
    process.stderr.write(output);
    this.lineCount = lines.length;
  }

  private formatStatus(status: StageStatus): string {
    const colors: Record<StageStatus, string> = {
      pending: "\x1b[90m waiting\x1b[0m",
      running: "\x1b[33m running\x1b[0m",
      done: "\x1b[32m   done\x1b[0m",
      failed: "\x1b[31m failed\x1b[0m",
      skipped: "\x1b[90mskipped\x1b[0m",
    };
    return colors[status];
  }

  private formatDuration(ms: number): string {
    if (ms < 1000) return `${ms}ms`;
    const s = Math.floor(ms / 1000);
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    return `${m}m ${s % 60}s`;
  }

  printSummary(success: boolean, totalDurationMs: number): void {
    process.stderr.write("\n");
    const status = success ? "\x1b[32mCompleted\x1b[0m" : "\x1b[31mFailed\x1b[0m";
    process.stderr.write(`${status} in ${this.formatDuration(totalDurationMs)}\n\n`);

    // Table header
    const header = "  Stage            Status    Time      Cost      Turns";
    const sep =    "  ─────            ──────    ────      ────      ─────";
    process.stderr.write(header + "\n" + sep + "\n");

    let totalCost = 0;
    for (const [, stage] of this.stages) {
      const name = stage.name.padEnd(16);
      const st = stage.status.padEnd(9);
      const time = (stage.durationMs ? this.formatDuration(stage.durationMs) : "-").padEnd(9);
      const cost = stage.costUsd !== undefined ? `$${stage.costUsd.toFixed(2)}` : "-";
      const turns = stage.turns !== undefined ? String(stage.turns) : "-";
      totalCost += stage.costUsd ?? 0;

      process.stderr.write(`  ${name} ${st} ${time} ${cost.padEnd(9)} ${turns}\n`);
    }

    process.stderr.write(`  ${"".padEnd(16)} ${"".padEnd(9)} ${"".padEnd(9)} ${"─".repeat(9)}\n`);
    process.stderr.write(`  ${"Total".padEnd(16)} ${"".padEnd(9)} ${"".padEnd(9)} $${totalCost.toFixed(2)}\n\n`);
  }
}
