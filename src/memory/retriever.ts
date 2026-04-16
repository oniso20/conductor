import type { MemoryStore } from "./store.js";
import type { MemoryConfig } from "./types.js";
import type { MemorySearchResult } from "./types.js";
import type { StageConfig } from "../types.js";

// Rough estimate: 1 token ≈ 4 chars
const CHARS_PER_TOKEN = 4;

export async function retrieveMemories(
  store: MemoryStore,
  stage: StageConfig,
  pipelineName: string,
  config: MemoryConfig
): Promise<string | undefined> {
  const maxChars = config.maxInjectTokens * CHARS_PER_TOKEN;

  // 1. Get memories from same stage in previous runs (most relevant)
  const stageMemories = store.getByStage(stage.name, undefined, 5);

  // 2. Search by keywords from the prompt
  const keywords = extractKeywords(stage.prompt);
  const searchMemories = keywords ? store.search(keywords, 10) : [];

  // 3. Merge and deduplicate, prioritizing stage-specific memories
  const seen = new Set<number>();
  const merged: MemorySearchResult[] = [];

  for (const m of stageMemories) {
    if (!seen.has(m.id)) {
      seen.add(m.id);
      merged.push(m);
    }
  }
  for (const m of searchMemories) {
    if (!seen.has(m.id)) {
      seen.add(m.id);
      merged.push(m);
    }
  }

  if (merged.length === 0) return undefined;

  // 4. Format and truncate to token budget
  const lines: string[] = [];
  let totalChars = 0;
  const accessedIds: number[] = [];

  for (const memory of merged) {
    const line = formatMemory(memory);
    if (totalChars + line.length > maxChars) break;
    lines.push(line);
    totalChars += line.length;
    accessedIds.push(memory.id);
  }

  if (lines.length === 0) return undefined;

  // Track access
  store.incrementAccess(accessedIds);

  return `## Project Memory (from previous runs)\n${lines.join("\n")}`;
}

function formatMemory(memory: MemorySearchResult): string {
  const age = relativeTime(memory.createdAt);
  const source = memory.sourceStage;
  return `- [${memory.category}] ${memory.content} (from ${source}, ${age})`;
}

function extractKeywords(prompt: string): string {
  // Strip template variables
  const cleaned = prompt
    .replace(/\{\{[^}]+\}\}/g, "")
    .replace(/[^\w\s]/g, " ");

  // Remove common stop words
  const stopWords = new Set([
    "the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for",
    "of", "with", "by", "from", "is", "are", "was", "were", "be", "been",
    "have", "has", "had", "do", "does", "did", "will", "would", "could",
    "should", "may", "might", "can", "this", "that", "these", "those",
    "it", "its", "you", "your", "we", "our", "they", "their", "what",
    "which", "who", "when", "where", "how", "not", "no", "all", "any",
    "if", "then", "else", "just", "only", "also", "here", "there",
  ]);

  const words = cleaned
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stopWords.has(w));

  // Take up to 15 most relevant words
  const unique = [...new Set(words)].slice(0, 15);
  return unique.join(" ");
}

function relativeTime(isoDate: string): string {
  const diff = Date.now() - new Date(isoDate).getTime();
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const weeks = Math.floor(days / 7);

  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7) return `${days}d ago`;
  return `${weeks}w ago`;
}
