import { z } from "zod";

const retrySchema = z.object({
  maxAttempts: z.number().int().positive().default(1),
  backoffMs: z.number().int().nonnegative().default(1000),
});

const permissionModeSchema = z.enum([
  "default",
  "acceptEdits",
  "bypassPermissions",
  "plan",
  "dontAsk",
]);

const effortSchema = z.enum(["low", "medium", "high", "max"]);

const mcpServerSchema = z.object({
  command: z.string().min(1),
  args: z.array(z.string()).optional(),
  env: z.record(z.string()).optional(),
});

const mcpServersSchema = z.record(mcpServerSchema);

const stageSchema = z.object({
  name: z.string().min(1),
  prompt: z.string().min(1),
  dependsOn: z.array(z.string()).default([]),
  artifact: z.string().optional(),
  model: z.string().optional(),
  permissionMode: permissionModeSchema.optional(),
  tools: z.array(z.string()).optional(),
  maxTurns: z.number().int().positive().optional(),
  maxBudgetUsd: z.number().positive().optional(),
  worktree: z.boolean().optional(),
  retry: retrySchema.optional(),
  systemPrompt: z.string().optional(),
  cwd: z.string().optional(),
  effort: effortSchema.optional(),
  mcpServers: mcpServersSchema.optional(),
  skill: z.string().optional(),
  dir: z.string().optional(),
  additionalDirs: z.array(z.string()).optional(),
});

const defaultsSchema = stageSchema
  .omit({ name: true, dependsOn: true, artifact: true, prompt: true, skill: true, dir: true })
  .partial();

const memorySchema = z.object({
  enabled: z.boolean().optional(),
  extraction: z.enum(["raw", "llm"]).optional(),
  maxInjectTokens: z.number().int().positive().optional(),
});

export const pipelineSchema = z.object({
  name: z.string().min(1),
  dirs: z.record(z.string()).optional(),
  defaults: defaultsSchema.optional(),
  mcpServers: mcpServersSchema.optional(),
  memory: memorySchema.optional(),
  stages: z.array(stageSchema).min(1),
});

export type PipelineSchemaInput = z.input<typeof pipelineSchema>;
