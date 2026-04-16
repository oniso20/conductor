import { MemoryStore } from "../memory/store.js";
import type { MemoryCategory } from "../memory/types.js";

export async function memoryCommand(
  subcommand: string,
  args: {
    cwd: string;
    query?: string;
    category?: string;
    limit?: number;
    olderThan?: number;
    unused?: boolean;
    confirm?: boolean;
  }
): Promise<void> {
  const store = new MemoryStore(args.cwd);

  try {
    switch (subcommand) {
      case "list":
        return listMemories(store, args);
      case "search":
        return searchMemories(store, args);
      case "stats":
        return showStats(store);
      case "prune":
        return pruneMemories(store, args);
      case "clear":
        return clearMemories(store, args);
      default:
        console.error(`Unknown memory command: ${subcommand}`);
        console.log(MEMORY_USAGE);
        process.exit(1);
    }
  } finally {
    store.close();
  }
}

function listMemories(
  store: MemoryStore,
  args: { category?: string; limit?: number }
): void {
  const memories = store.list({
    category: args.category as MemoryCategory | undefined,
    limit: args.limit ?? 20,
  });

  if (memories.length === 0) {
    console.log("No memories found. Run a pipeline to start learning.");
    return;
  }

  for (const m of memories) {
    const age = relativeTime(m.createdAt);
    const tags = m.tags.length > 0 ? ` [${m.tags.join(", ")}]` : "";
    console.log(
      `  \x1b[90m#${m.id}\x1b[0m [${categoryColor(m.category)}] ${m.content}${tags}`
    );
    console.log(
      `       from ${m.sourceStage} (${m.sourcePipeline}) ${age} | accessed ${m.accessCount}x`
    );
  }

  console.log(`\n  ${memories.length} memories shown`);
}

function searchMemories(
  store: MemoryStore,
  args: { query?: string }
): void {
  if (!args.query) {
    console.error("Error: search query required");
    process.exit(1);
  }

  const results = store.search(args.query, 15);

  if (results.length === 0) {
    console.log(`No memories matching "${args.query}"`);
    return;
  }

  console.log(`Found ${results.length} memories:\n`);
  for (const m of results) {
    const age = relativeTime(m.createdAt);
    console.log(
      `  \x1b[90m#${m.id}\x1b[0m [${categoryColor(m.category)}] ${m.content}`
    );
    console.log(`       from ${m.sourceStage} (${m.sourcePipeline}) ${age}`);
  }
}

function showStats(store: MemoryStore): void {
  const stats = store.stats();

  if (stats.total === 0) {
    console.log("No memories yet. Run a pipeline to start learning.");
    return;
  }

  console.log(`Memory Stats\n`);
  console.log(`  Total:      ${stats.total}`);
  console.log(`  Active:     ${stats.active}`);
  console.log(`  Superseded: ${stats.superseded}`);

  if (Object.keys(stats.byCategory).length > 0) {
    console.log(`\n  By Category:`);
    for (const [cat, count] of Object.entries(stats.byCategory)) {
      console.log(`    ${cat}: ${count}`);
    }
  }

  if (Object.keys(stats.byPipeline).length > 0) {
    console.log(`\n  By Pipeline:`);
    for (const [pipeline, count] of Object.entries(stats.byPipeline)) {
      console.log(`    ${pipeline}: ${count}`);
    }
  }

  if (stats.oldestAt) console.log(`\n  Oldest: ${stats.oldestAt}`);
  if (stats.newestAt) console.log(`  Newest: ${stats.newestAt}`);
}

function pruneMemories(
  store: MemoryStore,
  args: { olderThan?: number; unused?: boolean }
): void {
  if (!args.olderThan && !args.unused) {
    console.error("Error: specify --older-than <days> and/or --unused");
    process.exit(1);
  }

  const deleted = store.prune({
    olderThanDays: args.olderThan,
    unused: args.unused,
  });

  console.log(`Pruned ${deleted} memories`);
}

function clearMemories(
  store: MemoryStore,
  args: { confirm?: boolean }
): void {
  if (!args.confirm) {
    console.error("Error: use --confirm to clear all memories");
    process.exit(1);
  }

  const deleted = store.clear();
  console.log(`Cleared ${deleted} memories`);
}

function categoryColor(category: string): string {
  const colors: Record<string, string> = {
    decision: "\x1b[34mdecision\x1b[0m",
    pattern: "\x1b[32mpattern\x1b[0m",
    gotcha: "\x1b[33mgotcha\x1b[0m",
    fact: "\x1b[36mfact\x1b[0m",
    error: "\x1b[31merror\x1b[0m",
  };
  return colors[category] ?? category;
}

function relativeTime(isoDate: string): string {
  const diff = Date.now() - new Date(isoDate).getTime();
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  return `${days}d ago`;
}

export const MEMORY_USAGE = `
Usage: conductor memory <command> [options]

Commands:
  list                     List recent memories
  search <query>           Search memories by content
  stats                    Show memory statistics
  prune                    Remove old/unused memories
  clear --confirm          Delete all memories

Options:
  --category <cat>         Filter by category (decision|pattern|gotcha|fact|error)
  --limit <n>              Max results (default: 20)
  --older-than <days>      Prune memories older than N days
  --unused                 Prune memories never accessed
  --confirm                Confirm destructive operation
  --cwd <dir>              Project directory (default: .)
`.trim();
