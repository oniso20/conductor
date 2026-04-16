import { query } from "@anthropic-ai/claude-agent-sdk";
import type { MemoryStore } from "./store.js";
import type { MemoryInsert, MemoryCategory, MemoryConfig } from "./types.js";
import type { StageConfig, StageResult } from "../types.js";

const EXTRACTION_PROMPT = `Extract key learnings from this stage output. Return ONLY a JSON array.
Each object: { "content": "1-2 sentence learning", "category": "decision|pattern|gotcha|fact|error", "tags": ["tag1"] }

Categories:
- decision: architectural or design choices made
- pattern: coding patterns, conventions, or file structure discovered
- gotcha: things that were tricky, failed initially, or need special attention
- fact: project facts (tech stack, configs, dependencies)
- error: errors encountered and their resolution

Rules:
- Only extract info useful for FUTURE runs of similar tasks
- Max 5 items. Skip if nothing worth remembering.
- Include file paths in tags when relevant.

Stage: "{{stageName}}" in pipeline "{{pipelineName}}"

Output:
{{stageResult}}`;

export async function extractMemories(
  store: MemoryStore,
  pipelineName: string,
  stage: StageConfig,
  result: StageResult,
  projectDir: string,
  config: MemoryConfig
): Promise<void> {
  if (config.extraction === "llm") {
    await extractWithLlm(store, pipelineName, stage, result, projectDir);
  } else {
    extractRaw(store, pipelineName, stage, result, projectDir);
  }
}

function extractRaw(
  store: MemoryStore,
  pipelineName: string,
  stage: StageConfig,
  result: StageResult,
  projectDir: string
): void {
  const content = result.result.trim();
  if (!content || content.length < 20) return;

  // Truncate to ~500 chars for raw storage
  const truncated =
    content.length > 500 ? content.slice(0, 500) + "..." : content;

  const tags = [stage.name, pipelineName];
  if (stage.skill) tags.push(stage.skill);

  const memory: MemoryInsert = {
    content: truncated,
    category: inferCategory(stage),
    sourcePipeline: pipelineName,
    sourceStage: stage.name,
    tags,
    projectDir,
  };

  // Check for near-duplicate before inserting
  const existing = store.findSimilar(truncated);
  if (existing) {
    const newId = store.insert(memory);
    store.supersede(existing.id, newId);
  } else {
    store.insert(memory);
  }
}

async function extractWithLlm(
  store: MemoryStore,
  pipelineName: string,
  stage: StageConfig,
  result: StageResult,
  projectDir: string
): Promise<void> {
  const stageResult =
    result.result.length > 3000
      ? result.result.slice(0, 3000) + "..."
      : result.result;

  const prompt = EXTRACTION_PROMPT.replace("{{stageName}}", stage.name)
    .replace("{{pipelineName}}", pipelineName)
    .replace("{{stageResult}}", stageResult);

  let responseText = "";

  try {
    for await (const message of query({
      prompt,
      options: {
        model: "claude-sonnet-4-6",
        effort: "low",
        maxTurns: 1,
        maxBudgetUsd: 0.02,
        tools: [],
        permissionMode: "plan",
        persistSession: false,
      },
    })) {
      if (message.type === "result" && message.subtype === "success") {
        responseText = message.result ?? "";
      }
    }
  } catch {
    // Fall back to raw extraction on LLM failure
    extractRaw(store, pipelineName, stage, result, projectDir);
    return;
  }

  // Parse JSON array from response
  const jsonMatch = responseText.match(/\[[\s\S]*\]/);
  if (!jsonMatch) {
    extractRaw(store, pipelineName, stage, result, projectDir);
    return;
  }

  try {
    const items = JSON.parse(jsonMatch[0]) as {
      content: string;
      category: string;
      tags: string[];
    }[];

    for (const item of items.slice(0, 5)) {
      const category = validateCategory(item.category);
      const memory: MemoryInsert = {
        content: item.content.slice(0, 500),
        category,
        sourcePipeline: pipelineName,
        sourceStage: stage.name,
        tags: [...(item.tags ?? []), stage.name, pipelineName],
        projectDir,
      };

      const existing = store.findSimilar(item.content);
      if (existing) {
        const newId = store.insert(memory);
        store.supersede(existing.id, newId);
      } else {
        store.insert(memory);
      }
    }
  } catch {
    extractRaw(store, pipelineName, stage, result, projectDir);
  }
}

function inferCategory(stage: StageConfig): MemoryCategory {
  const name = stage.name.toLowerCase();
  const skill = stage.skill?.toLowerCase() ?? "";

  if (name.includes("plan") || skill.includes("plan")) return "decision";
  if (name.includes("review") || skill === "review" || skill === "cso")
    return "pattern";
  if (name.includes("test") || skill === "qa") return "gotcha";
  if (name.includes("lint") || name.includes("fix")) return "error";
  return "fact";
}

function validateCategory(cat: string): MemoryCategory {
  const valid: MemoryCategory[] = [
    "decision",
    "pattern",
    "gotcha",
    "fact",
    "error",
  ];
  return valid.includes(cat as MemoryCategory)
    ? (cat as MemoryCategory)
    : "fact";
}
