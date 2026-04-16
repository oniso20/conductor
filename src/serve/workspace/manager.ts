import { mkdirSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { Issue, HooksConfig } from "../types.js";

export class WorkspaceManager {
  constructor(private baseDir: string) {}

  getPath(issue: Issue): string {
    return join(this.baseDir, issue.identifier);
  }

  exists(issue: Issue): boolean {
    return existsSync(this.getPath(issue));
  }

  async create(issue: Issue, hooks: HooksConfig): Promise<string> {
    const workspacePath = this.getPath(issue);
    mkdirSync(workspacePath, { recursive: true });

    if (hooks.after_create) {
      await this.runHook("after_create", hooks.after_create, workspacePath, issue);
    }

    return workspacePath;
  }

  async beforeRun(workspacePath: string, issue: Issue, hooks: HooksConfig): Promise<void> {
    if (hooks.before_run) {
      await this.runHook("before_run", hooks.before_run, workspacePath, issue);
    }
  }

  async afterRun(workspacePath: string, issue: Issue, hooks: HooksConfig): Promise<void> {
    if (hooks.after_run) {
      await this.runHook("after_run", hooks.after_run, workspacePath, issue);
    }
  }

  async remove(workspacePath: string, issue: Issue, hooks: HooksConfig): Promise<void> {
    if (hooks.before_remove) {
      await this.runHook("before_remove", hooks.before_remove, workspacePath, issue);
    }
    if (existsSync(workspacePath)) {
      rmSync(workspacePath, { recursive: true, force: true });
    }
  }

  ensureBaseDir(): void {
    mkdirSync(this.baseDir, { recursive: true });
  }

  private async runHook(
    name: string,
    command: string,
    cwd: string,
    issue: Issue
  ): Promise<void> {
    const env: Record<string, string> = {
      ...process.env as Record<string, string>,
      ISSUE_ID: issue.id,
      ISSUE_IDENTIFIER: issue.identifier,
      ISSUE_TITLE: issue.title,
      ISSUE_URL: issue.url,
      ISSUE_STATE: issue.state,
      ISSUE_BRANCH: issue.branchName ?? issue.identifier,
      WORKSPACE_PATH: cwd,
    };

    const proc = Bun.spawn(["sh", "-c", command], {
      cwd,
      env,
      stdout: "pipe",
      stderr: "pipe",
    });

    const exitCode = await proc.exited;
    if (exitCode !== 0) {
      const stderr = await new Response(proc.stderr).text();
      throw new Error(
        `Hook "${name}" failed (exit ${exitCode}): ${stderr.trim()}`
      );
    }
  }
}
