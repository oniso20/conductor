#!/usr/bin/env bun
/**
 * MCP server that exposes the orchestrator's memory system to Claude Code agents.
 * Agents can search, add, and manage project memories during their work.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { MemoryStore } from "../src/memory/store.js";

const projectDir = process.env.PROJECT_DIR ?? process.cwd();
const store = new MemoryStore(projectDir);

const server = new McpServer({
  name: "orchestrator-memory",
  version: "1.0.0",
});

// --- Tools ---

server.tool(
  "memory_search",
  "Search project memories for relevant knowledge. Use this BEFORE starting work to find what previous agents learned about similar tasks, patterns, gotchas, and architectural decisions.",
  { query: z.string().describe("Search query — use keywords about what you're working on") },
  async ({ query }) => {
    const results = store.search(query, 10);
    if (results.length === 0) {
      return { content: [{ type: "text", text: "No relevant memories found." }] };
    }
    const formatted = results.map((m) => {
      const age = relativeTime(m.createdAt);
      return `[${m.category}] ${m.content} (from ${m.sourceStage}, ${age})`;
    });
    return {
      content: [{ type: "text", text: `Found ${results.length} memories:\n\n${formatted.join("\n")}` }],
    };
  }
);

server.tool(
  "memory_add",
  "Store a new learning for future agents. Use this when you discover something that would help future runs: architectural decisions, patterns, gotchas, errors and their fixes, or important project facts.",
  {
    content: z.string().describe("The learning — 1-2 clear sentences"),
    category: z.enum(["decision", "pattern", "gotcha", "fact", "error"]).describe(
      "decision: architectural/design choice. pattern: coding convention. gotcha: tricky issue. fact: project info. error: bug and fix."
    ),
    tags: z.array(z.string()).optional().describe("Relevant tags: file paths, feature names, tech names"),
    pipeline: z.string().optional().describe("Pipeline name (auto-detected if omitted)"),
    stage: z.string().optional().describe("Stage name (auto-detected if omitted)"),
  },
  async ({ content, category, tags, pipeline, stage }) => {
    const existing = store.findSimilar(content);
    const id = store.insert({
      content,
      category,
      sourcePipeline: pipeline ?? process.env.PIPELINE_NAME ?? "manual",
      sourceStage: stage ?? process.env.STAGE_NAME ?? "agent",
      tags: tags ?? [],
      projectDir,
    });

    if (existing) {
      store.supersede(existing.id, id);
      return {
        content: [{ type: "text", text: `Memory #${id} saved (superseded #${existing.id}).` }],
      };
    }
    return { content: [{ type: "text", text: `Memory #${id} saved.` }] };
  }
);

server.tool(
  "memory_recall_stage",
  "Recall what previous runs of a specific stage learned. Use this to see what happened in past runs of the same stage you're working in.",
  {
    stage_name: z.string().describe("Stage name to recall memories from"),
    pipeline_name: z.string().optional().describe("Filter by pipeline name"),
  },
  async ({ stage_name, pipeline_name }) => {
    const memories = store.getByStage(stage_name, pipeline_name, 10);
    if (memories.length === 0) {
      return { content: [{ type: "text", text: `No memories from stage "${stage_name}".` }] };
    }
    const formatted = memories.map((m) => {
      const age = relativeTime(m.createdAt);
      return `[${m.category}] ${m.content} (${age})`;
    });
    return {
      content: [{ type: "text", text: `Memories from "${stage_name}":\n\n${formatted.join("\n")}` }],
    };
  }
);

server.tool(
  "memory_stats",
  "Get overview of the project's memory bank — total memories, categories, pipelines.",
  {},
  async () => {
    const stats = store.stats();
    if (stats.total === 0) {
      return { content: [{ type: "text", text: "No memories yet." }] };
    }
    const lines = [
      `Total: ${stats.active} active (${stats.superseded} superseded)`,
      "",
      "By category:",
      ...Object.entries(stats.byCategory).map(([k, v]) => `  ${k}: ${v}`),
      "",
      "By pipeline:",
      ...Object.entries(stats.byPipeline).map(([k, v]) => `  ${k}: ${v}`),
    ];
    return { content: [{ type: "text", text: lines.join("\n") }] };
  }
);

// --- Resources ---

server.resource(
  "memory://project-context",
  "memory://project-context",
  async () => {
    const memories = store.list({ limit: 30, activeOnly: true });
    if (memories.length === 0) {
      return { contents: [{ uri: "memory://project-context", text: "No project memories yet.", mimeType: "text/plain" }] };
    }

    const byCategory: Record<string, string[]> = {};
    for (const m of memories) {
      if (!byCategory[m.category]) byCategory[m.category] = [];
      byCategory[m.category].push(m.content);
    }

    const sections = Object.entries(byCategory).map(([cat, items]) => {
      return `### ${cat.charAt(0).toUpperCase() + cat.slice(1)}s\n${items.map((i) => `- ${i}`).join("\n")}`;
    });

    return {
      contents: [{
        uri: "memory://project-context",
        text: `# Project Memory\n\n${sections.join("\n\n")}`,
        mimeType: "text/markdown",
      }],
    };
  }
);

// --- Helpers ---

function relativeTime(isoDate: string): string {
  const diff = Date.now() - new Date(isoDate).getTime();
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  return `${days}d ago`;
}

// --- Start ---

const transport = new StdioServerTransport();
await server.connect(transport);
