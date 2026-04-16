import { statSync } from "node:fs";
import { parseWorkflowFile } from "./parser.js";
import type { WorkflowConfig } from "../types.js";

/**
 * Watches a WORKFLOW.md file for changes by checking mtime.
 * Designed to be called on each poll tick — not a persistent file watcher.
 */
export class WorkflowWatcher {
  private lastMtime = 0;
  private filePath: string;

  constructor(filePath: string) {
    this.filePath = filePath;
    this.lastMtime = this.getMtime();
  }

  /**
   * Check if the file has changed since last check.
   * If changed, parse and return the new config. Otherwise return null.
   */
  async check(): Promise<WorkflowConfig | null> {
    const currentMtime = this.getMtime();
    if (currentMtime <= this.lastMtime) return null;

    this.lastMtime = currentMtime;
    return parseWorkflowFile(this.filePath);
  }

  private getMtime(): number {
    try {
      return statSync(this.filePath).mtimeMs;
    } catch {
      return 0;
    }
  }
}
