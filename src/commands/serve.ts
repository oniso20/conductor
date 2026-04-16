import { resolve } from "node:path";
import { parseWorkflowFile } from "../serve/workflow/parser.js";
import { createTracker } from "../serve/tracker/factory.js";
import { Orchestrator } from "../serve/orchestrator/loop.js";
import { WorkflowWatcher } from "../serve/workflow/watcher.js";
import type { ServeOptions } from "../serve/types.js";

export async function serveCommand(
  workflowPath: string,
  options: ServeOptions & { ui?: boolean; port?: number }
): Promise<void> {
  const resolvedPath = resolve(workflowPath);
  const config = await parseWorkflowFile(resolvedPath);
  const tracker = createTracker(config.tracker);

  const orchestrator = new Orchestrator(config, tracker, options);
  const watcher = new WorkflowWatcher(resolvedPath);

  // Start web UI if --ui flag is passed
  if (options.ui) {
    const { startUIServer } = await import("../ui/server.js");
    const { Broadcaster } = await import("../ui/ws/broadcaster.js");
    const { MemoryStore } = await import("../memory/store.js");

    const broadcaster = new Broadcaster();
    orchestrator.setBroadcaster(broadcaster);

    await startUIServer({
      port: options.port ?? 3141,
      cwd: options.cwd,
      context: {
        memoryStore: new MemoryStore(options.cwd),
        sessions: orchestrator.getSessions(),
        workflowPath: resolvedPath,
        cwd: options.cwd,
      },
      broadcaster,
    });
  }

  // Graceful shutdown
  const shutdown = async () => {
    await orchestrator.shutdown();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  // Start a background check for WORKFLOW.md changes on each poll interval
  const watchInterval = setInterval(async () => {
    try {
      const newConfig = await watcher.check();
      if (newConfig) {
        orchestrator.reloadConfig(newConfig);
      }
    } catch (err) {
      console.error(
        `Error reloading WORKFLOW.md: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }, config.pollIntervalMs);

  try {
    await orchestrator.start();
  } finally {
    clearInterval(watchInterval);
  }
}
