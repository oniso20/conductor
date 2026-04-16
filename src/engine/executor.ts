import { buildDag, printDag } from "./dag.js";
import { runAgent, AgentError } from "./agent-runner.js";
import { ArtifactStore } from "../artifacts/store.js";
import { Logger } from "../logging/logger.js";
import { MemoryStore } from "../memory/store.js";
import { extractMemories } from "../memory/extractor.js";
import { retrieveMemories } from "../memory/retriever.js";
import { DEFAULT_MEMORY_CONFIG } from "../memory/types.js";
import type { MemoryConfig } from "../memory/types.js";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  PipelineConfig,
  McpServer,
  ResolvedStage,
  StageConfig,
  StageResult,
  PipelineResult,
  RunOptions,
} from "../types.js";

export async function executePipeline(
  config: PipelineConfig,
  opts: RunOptions
): Promise<PipelineResult> {
  const dag = buildDag(config.stages);
  const stageNames = config.stages.map((s) => s.name);

  // Dry run: just print the DAG
  if (opts.dryRun) {
    console.log(`Pipeline: ${config.name}\n`);
    console.log(printDag(dag));
    console.log(`\nStages: ${stageNames.length}`);
    console.log(`Concurrency: ${opts.concurrency}`);
    if (opts.input) console.log(`Input: ${opts.input}`);
    const memEnabled = config.memory?.enabled !== false;
    console.log(`Memory: ${memEnabled ? "enabled" : "disabled"}`);
    return {
      name: config.name,
      stages: new Map(),
      totalCostUsd: 0,
      totalDurationMs: 0,
      success: true,
    };
  }

  // Initialize memory store
  const memoryConfig: MemoryConfig = {
    ...DEFAULT_MEMORY_CONFIG,
    ...config.memory,
    enabled: config.memory?.enabled !== false,
  };
  const memoryStore = memoryConfig.enabled
    ? new MemoryStore(opts.cwd)
    : null;
  const runId = memoryStore?.logRun(config.name, opts.input);

  // Build global MCP servers, injecting memory server if enabled
  const globalMcpServers: Record<string, McpServer> = { ...config.mcpServers };
  if (memoryConfig.enabled) {
    const mcpPath = resolve(dirname(fileURLToPath(import.meta.url)), "../../mcp/memory-server.ts");
    globalMcpServers["orchestrator-memory"] = {
      command: "bun",
      args: ["run", mcpPath],
      env: { PROJECT_DIR: opts.cwd },
    };
  }

  const logger = new Logger(stageNames, opts.verbose);
  const artifacts = new ArtifactStore();
  const results = new Map<string, StageResult>();
  const pendingExtractions: Promise<void>[] = [];
  const startTime = Date.now();
  let totalCost = 0;

  try {
    for (const layer of dag.layers) {
      // Run all stages in this layer concurrently (capped by concurrency)
      const tasks = layer.map((stageName) => async () => {
        const stageConfig = config.stages.find((s) => s.name === stageName)!;
        const resolved = await resolveStageAsync(
          stageConfig, config, artifacts, opts, memoryStore, memoryConfig
        );

        logger.stageStarted(stageName);

        const result = await runStageWithRetry(resolved, logger, opts, globalMcpServers);

        // Store artifact if configured
        if (stageConfig.artifact) {
          artifacts.set(stageConfig.artifact, result.result);
        }

        // Extract memories from stage result (tracked for cleanup)
        if (memoryStore) {
          const extraction = extractMemories(
            memoryStore, config.name, stageConfig, result, opts.cwd, memoryConfig
          ).catch((err) =>
            logger.stageOutput(stageName, `Memory extraction failed: ${err}`)
          );
          pendingExtractions.push(extraction);
        }

        logger.stageDone(stageName, result);
        results.set(stageName, result);
        totalCost += result.costUsd ?? 0;

        // Persist stage result to DB immediately (survives pipeline failure)
        if (memoryStore && runId) {
          memoryStore.saveStageResult(
            runId, stageName, "done",
            result.costUsd, result.turns, result.durationMs
          );
        }

        // Check pipeline budget
        if (opts.budgetUsd && totalCost > opts.budgetUsd) {
          throw new Error(
            `Pipeline budget exceeded: $${totalCost.toFixed(2)} > $${opts.budgetUsd.toFixed(2)}`
          );
        }

        return result;
      });

      // Run with concurrency limit
      await promisePool(tasks, opts.concurrency);
    }

    // Wait for all memory extractions to finish before closing DB
    await Promise.allSettled(pendingExtractions);
  } catch (err) {
    // Save the failed stage result if it was an agent error
    if (memoryStore && runId && err instanceof AgentError) {
      memoryStore.saveStageResult(
        runId, err.stageName, "failed",
        undefined, undefined, undefined, err.message
      );
    }
    if (memoryStore && runId) memoryStore.completeRun(runId, false);
    memoryStore?.close();
    const totalDurationMs = Date.now() - startTime;
    logger.printSummary(false, totalDurationMs);
    throw err;
  }

  if (memoryStore && runId) memoryStore.completeRun(runId, true);
  memoryStore?.close();

  const totalDurationMs = Date.now() - startTime;
  logger.printSummary(true, totalDurationMs);

  return {
    name: config.name,
    stages: results,
    totalCostUsd: totalCost,
    totalDurationMs,
    success: true,
  };
}

async function resolveStageAsync(
  stage: StageConfig,
  config: PipelineConfig,
  artifacts: ArtifactStore,
  opts: RunOptions,
  memoryStore: MemoryStore | null,
  memoryConfig: MemoryConfig
): Promise<ResolvedStage> {
  const defaults = config.defaults ?? {};
  const dirs = config.dirs ?? {};

  // Resolve dir name to path
  const resolvedCwd = resolveDir(stage.dir ?? stage.cwd, dirs, defaults.cwd, opts.cwd);

  // Resolve additionalDirs: named refs + defaults
  const additionalDirNames = stage.additionalDirs ?? defaults.additionalDirs ?? [];
  const resolvedAdditionalDirs = additionalDirNames
    .map((d) => dirs[d] ?? d)
    .filter((d) => d !== resolvedCwd);

  // Retrieve relevant memories and inject into systemPrompt
  const baseSystemPrompt = stage.systemPrompt ?? defaults.systemPrompt ?? "";
  let systemPrompt: string | undefined = baseSystemPrompt || undefined;

  if (memoryStore) {
    const memoryBlock = await retrieveMemories(
      memoryStore, stage, config.name, memoryConfig
    );
    if (memoryBlock) {
      systemPrompt = systemPrompt
        ? `${memoryBlock}\n\n${systemPrompt}`
        : memoryBlock;
    }
  }

  return {
    name: stage.name,
    prompt: stage.prompt,
    dependsOn: stage.dependsOn,
    artifact: stage.artifact,
    model: stage.model ?? defaults.model,
    permissionMode: stage.permissionMode ?? defaults.permissionMode,
    tools: stage.tools ?? defaults.tools,
    maxTurns: stage.maxTurns ?? defaults.maxTurns,
    maxBudgetUsd: stage.maxBudgetUsd ?? defaults.maxBudgetUsd,
    worktree: stage.worktree ?? defaults.worktree,
    retry: stage.retry ?? defaults.retry,
    systemPrompt,
    cwd: resolvedCwd,
    effort: stage.effort ?? defaults.effort,
    mcpServers: stage.mcpServers ?? defaults.mcpServers,
    skill: stage.skill,
    dir: stage.dir,
    additionalDirs: stage.additionalDirs,
    resolvedAdditionalDirs: resolvedAdditionalDirs.length > 0 ? resolvedAdditionalDirs : undefined,
    resolvedPrompt: resolvePromptWithSkill(
      artifacts.interpolate(stage.prompt, opts.input),
      stage.skill
    ),
  };
}

function resolveDir(
  dirOrName: string | undefined,
  dirs: Record<string, string>,
  defaultCwd: string | undefined,
  fallbackCwd: string
): string {
  if (!dirOrName) return defaultCwd ?? fallbackCwd;
  if (dirs[dirOrName]) return dirs[dirOrName];
  return dirOrName;
}

function resolvePromptWithSkill(prompt: string, skill?: string): string {
  if (!skill) return prompt;
  const cmd = skill.startsWith("/") ? skill : `/${skill}`;
  return `${cmd}\n\n${prompt}`;
}

async function runStageWithRetry(
  stage: ResolvedStage,
  logger: Logger,
  opts: RunOptions,
  globalMcpServers?: Record<string, import("../types.js").McpServer>
): Promise<StageResult> {
  const maxAttempts = stage.retry?.maxAttempts ?? 1;
  const backoffMs = stage.retry?.backoffMs ?? 1000;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await runAgent(stage, logger, opts.cwd, globalMcpServers);
    } catch (err) {
      if (attempt === maxAttempts) {
        const msg = err instanceof Error ? err.message : String(err);
        logger.stageFailed(stage.name, msg);
        throw new AgentError(stage.name, msg);
      }
      const delay = backoffMs * Math.pow(2, attempt - 1);
      logger.stageOutput(
        stage.name,
        `Attempt ${attempt} failed, retrying in ${delay}ms...`
      );
      await Bun.sleep(delay);
    }
  }

  throw new Error("Unreachable");
}

async function promisePool<T>(
  tasks: (() => Promise<T>)[],
  concurrency: number
): Promise<T[]> {
  const results: T[] = [];
  let index = 0;

  async function runNext(): Promise<void> {
    while (index < tasks.length) {
      const i = index++;
      results[i] = await tasks[i]();
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, tasks.length) },
    () => runNext()
  );
  await Promise.all(workers);
  return results;
}
