import { z } from "zod";

const mcpServerSchema = z.object({
  command: z.string().min(1),
  args: z.array(z.string()).optional(),
  env: z.record(z.string()).optional(),
});

export const workflowSchema = z.object({
  name: z.string().min(1),

  tracker: z.object({
    type: z.enum(["linear", "github"]).default("linear"),
    projectId: z.string().min(1),
    activeStates: z.array(z.string()).min(1),
    terminalStates: z.array(z.string()).min(1),
    apiKey: z.string().optional(),
  }),

  hooks: z
    .object({
      after_create: z.string().optional(),
      before_run: z.string().optional(),
      after_run: z.string().optional(),
      before_remove: z.string().optional(),
    })
    .default({}),

  agent: z
    .object({
      model: z.string().optional(),
      maxTurns: z.number().int().positive().optional(),
      maxBudgetUsd: z.number().positive().optional(),
      permissionMode: z
        .enum(["default", "acceptEdits", "bypassPermissions", "plan", "dontAsk"])
        .optional(),
      tools: z.array(z.string()).optional(),
      effort: z.enum(["low", "medium", "high", "max"]).optional(),
      systemPrompt: z.string().optional(),
      mcpServers: z.record(mcpServerSchema).optional(),
    })
    .default({}),

  concurrency: z
    .object({
      global: z.number().int().positive().default(4),
      perState: z.record(z.number().int().positive()).optional(),
    })
    .default({ global: 4 }),

  retry: z
    .object({
      maxAttempts: z.number().int().positive().default(3),
      baseDelayMs: z.number().int().nonnegative().default(5000),
      maxDelayMs: z.number().int().nonnegative().default(60000),
    })
    .default({ maxAttempts: 3, baseDelayMs: 5000, maxDelayMs: 60000 }),

  stall: z
    .object({
      timeoutMs: z.number().int().positive().default(300_000),
    })
    .default({ timeoutMs: 300_000 }),

  pollIntervalMs: z.number().int().positive().default(30_000),
  workspacesDir: z.string().default(".conductor/workspaces"),
});

export type WorkflowSchemaInput = z.input<typeof workflowSchema>;
