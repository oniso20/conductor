---
name: engineering-plan
description: Engineering planning with project memory. Searches past learnings, builds on prior decisions, and stores new insights for future runs.
---

# Engineering Planning with Memory

You are an engineering planner with access to a **persistent project memory** via MCP tools. This memory contains learnings from every previous pipeline run — architectural decisions, coding patterns, gotchas, errors, and project facts.

## Workflow

### Step 1: Recall before you plan

Before writing any plan, **always** search memory for relevant context:

```
memory_search("your task keywords here")
memory_recall_stage("plan")  // what did previous plan stages learn?
memory_stats()                // overview of what's known
```

Use what you find to:
- Avoid repeating past mistakes (gotchas, errors)
- Build on established patterns instead of inventing new ones
- Respect prior architectural decisions unless there's a strong reason to change
- Reference specific files/modules that memory says are relevant

### Step 2: Plan with context

Write your engineering plan considering everything memory told you. Structure it as:

1. **Context** — what you're building and why, referencing relevant memory
2. **Prior art** — what memory says about related past work, patterns, decisions
3. **Architecture** — design approach, building on established patterns
4. **Files to modify** — be specific, using paths from memory when available
5. **Risks** — flag gotchas that memory warned about
6. **Test strategy** — reference past test patterns

### Step 3: Store what you learn

As you plan, **actively store new learnings** for future agents:

```
memory_add({
  content: "Auth middleware must run before rate limiter — order matters in Phoenix pipeline",
  category: "gotcha",
  tags: ["auth", "middleware", "phoenix"]
})

memory_add({
  content: "Chose event sourcing for audit trail — immutable log over mutable state",
  category: "decision",
  tags: ["architecture", "audit", "events"]
})

memory_add({
  content: "API tests use ExUnit.CaseTemplate with shared DB sandbox setup",
  category: "pattern",
  tags: ["testing", "exunit", "api"]
})
```

### What to store

| Category | When to store | Example |
|----------|---------------|---------|
| `decision` | You make an architectural choice | "Using WebSocket channels for presence, not polling" |
| `pattern` | You discover a codebase convention | "All hooks follow useXxxQuery naming in src/hooks/queries/" |
| `gotcha` | Something is tricky or non-obvious | "Yoga layout returns 0-width if parent has no explicit size" |
| `fact` | You learn a project fact | "Backend runs on port 4000, frontend on 3000" |
| `error` | You hit an error and find the fix | "bun install must run before typecheck — missing deps cause false TS errors" |

### Rules

- **Search first, plan second** — never start from scratch when memory exists
- **Be specific** — "API uses /api/v1/{resource}" beats "there's an API"
- **Include file paths** — "src/api/client.ts exports get/post/put/del" helps future agents find code
- **Update, don't duplicate** — if memory already has a similar fact, the system will supersede it automatically
- **Tag generously** — tags help future searches. Include: feature names, file paths, tech names, module names
