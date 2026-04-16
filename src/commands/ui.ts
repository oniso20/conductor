import { resolve } from "node:path";
import { existsSync } from "node:fs";
import { startUIServer } from "../ui/server.js";
import { Broadcaster } from "../ui/ws/broadcaster.js";
import { MemoryStore } from "../memory/store.js";
import type { AgentSession } from "../serve/types.js";
import type { UIServerOptions } from "../ui/server.js";

export type UIOptions = {
  port: number;
  cwd: string;
  workflowPath?: string;
};

export async function uiCommand(options: UIOptions): Promise<void> {
  const cwd = resolve(options.cwd);

  // Always create the memory store (creates DB if it doesn't exist)
  const memoryStore = new MemoryStore(cwd);

  // Resolve workflow path
  const workflowPath = options.workflowPath
    ? resolve(options.workflowPath)
    : existsSync(resolve(cwd, "WORKFLOW.md"))
      ? resolve(cwd, "WORKFLOW.md")
      : null;

  const sessions = new Map<string, AgentSession>();
  const broadcaster = new Broadcaster();

  await startUIServer({
    port: options.port,
    cwd,
    context: {
      memoryStore,
      sessions,
      workflowPath,
      cwd,
    },
    broadcaster,
  });

  // Keep the process alive
  await new Promise(() => {});
}
