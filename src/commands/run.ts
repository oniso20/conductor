import { loadPipelineFromFile } from "../config/loader.js";
import { executePipeline } from "../engine/executor.js";
import type { RunOptions } from "../types.js";

export async function runCommand(
  configPath: string,
  opts: RunOptions
): Promise<void> {
  const config = await loadPipelineFromFile(configPath);

  try {
    const result = await executePipeline(config, opts);

    if (!opts.dryRun) {
      // Output final result to stdout (for piping)
      const lastStage = config.stages[config.stages.length - 1];
      const lastResult = result.stages.get(lastStage.name);
      if (lastResult?.result) {
        console.log(lastResult.result);
      }
    }
  } catch (err) {
    console.error(
      `\x1b[31mPipeline failed\x1b[0m: ${err instanceof Error ? err.message : err}`
    );
    process.exit(1);
  }
}
