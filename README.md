# Conductor

**A DAG engine for multi-stage Claude agent workflows.**

Most agent work that matters is multi-phase: plan, then implement, then review, then test. Run those serially in a single long session and the agent burns context and loses focus. Run them as separate one-shot prompts and there's no state between stages, no cost control, and no way to fan out work in parallel.

Conductor is the missing orchestration layer. You describe the workflow as a YAML DAG, it runs each stage with the [Claude Agent SDK](https://www.npmjs.com/package/@anthropic-ai/claude-agent-sdk), passes artifacts downstream, enforces concurrency and budget limits, and accumulates learnings in a searchable project memory across runs.

## Features

- **YAML DAGs** — declare stages and `dependsOn` edges; Conductor topologically sorts and runs each layer in parallel.
- **Bounded concurrency** — cap parallel agents globally or per-stage; back off on retry with exponential delay.
- **Artifact passing** — any stage can emit an `artifact` that downstream stages interpolate into their prompts via `{{artifacts.name}}`.
- **Persistent memory** — SQLite + FTS5 store of decisions / patterns / gotchas / facts / errors, extracted by an LLM after each stage and auto-injected into relevant future stages.
- **Git worktree isolation** — stages marked `worktree: true` run in their own checkout so parallel branches never collide.
- **Cost and budget controls** — per-stage `maxBudgetUsd`, pipeline-wide `--budget`, and `maxTurns` caps. Pipelines abort on budget overrun.
- **Retry with backoff** — declarative `retry` block per stage, plus stall detection in serve mode.
- **MCP server attachment** — attach [Model Context Protocol](https://modelcontextprotocol.io) servers globally or per-stage. Memory is exposed as its own MCP server so agents can search and add entries directly.
- **Skills** — invoke built-in Claude Code skills (`review`, `qa`, `ship`, etc.) as stages.
- **Serve mode** — continuous ticket-driven orchestration: poll Linear, dispatch agents on eligible issues, reconcile when tickets move to terminal states. Think [OpenAI Symphony](https://github.com/openai/symphony) for Claude.
- **Web dashboard** — live view of agent sessions, costs, memory browser, pipeline run history.

## Quick Start

```bash
bun install

# Run a pipeline
bun run src/cli.ts run examples/code-review.yaml -i "review the diff on the current branch"

# Dry run — print the execution plan without running
bun run src/cli.ts run examples/feature-scaffold.yaml --dry-run

# Validate a config without running
bun run src/cli.ts validate examples/research-report.yaml

# Browse memory
bun run src/cli.ts memory list
bun run src/cli.ts memory search "auth middleware"

# Continuous ticket-driven mode
bun run src/cli.ts serve examples/WORKFLOW.md

# Web dashboard
bun run src/cli.ts ui
```

## Minimal Pipeline

```yaml
name: plan-and-implement

defaults:
  model: claude-sonnet-4-6
  permissionMode: acceptEdits
  maxTurns: 20
  tools: [Read, Edit, Bash, Glob, Grep]

stages:
  - name: plan
    prompt: |
      Analyse the codebase and create an implementation plan for:
      {{input}}
    permissionMode: plan
    tools: [Read, Glob, Grep]
    artifact: planOutput

  - name: implement
    dependsOn: [plan]
    prompt: |
      Follow this plan exactly:
      {{artifacts.planOutput}}
    maxTurns: 30

  - name: review
    dependsOn: [implement]
    skill: review
    prompt: Review the changes from the implementation stage.
```

Run it:

```bash
bun run src/cli.ts run pipeline.yaml -i "add a /health endpoint"
```

## Architecture

```
           ┌─────────────────┐
           │    cli.ts       │
           └────────┬────────┘
                    │
      ┌─────────────┼──────────────┐
      │             │              │
 ┌────▼────┐   ┌────▼────┐    ┌────▼────┐
 │  run    │   │  serve  │    │   ui    │
 └────┬────┘   └────┬────┘    └────┬────┘
      │             │              │
      ▼             ▼              ▼
 ┌──────────────────────────────────────┐
 │ engine/                              │
 │   dag.ts       ← topo sort, cycles   │
 │   executor.ts  ← layer-by-layer run  │
 │   agent-runner ← Claude Agent SDK    │
 └──────────────┬───────────────────────┘
                │
   ┌────────────┼─────────────┬─────────────┐
   ▼            ▼             ▼             ▼
┌────────┐ ┌─────────┐  ┌──────────┐  ┌─────────┐
│memory/ │ │artifacts│  │  mcp/    │  │ logging │
│ SQLite │ │ store   │  │ servers  │  │         │
│ + FTS5 │ │         │  │          │  │         │
└────────┘ └─────────┘  └──────────┘  └─────────┘
```

Each run proceeds layer by layer:

```
Layer 1: [plan]
Layer 2: [backend, frontend]            ← parallel
Layer 3: [review-backend, review-frontend]  ← parallel
Layer 4: [integration]
```

Independent stages run in parallel, bounded by `--concurrency`. Artifacts from earlier layers are templated into later prompts via `{{artifacts.stageName}}`. A post-stage memory extractor reads each stage's transcript, distils decisions / patterns / gotchas / facts / errors, and writes them to the SQLite FTS5 store. The next run's retriever searches memory and injects the top-k relevant entries into each stage's system context.

## Memory

Memories are categorised and searchable:

```bash
conductor memory list
conductor memory search "auth middleware"
conductor memory stats
conductor memory prune --older-than 30 --unused --confirm
```

Categories: `decision`, `pattern`, `gotcha`, `fact`, `error`.

A memory MCP server is auto-injected when memory is enabled, exposing `memory_search`, `memory_add`, and `memory_recall_stage` tools directly to agents inside a stage.

## Serve Mode

```bash
conductor serve WORKFLOW.md
```

`WORKFLOW.md` has YAML frontmatter for config and a prompt template body. Conductor polls the configured issue tracker, dispatches Claude agents to eligible issues, runs lifecycle hooks at workspace create / run / remove boundaries, retries with backoff on failures, kills stalled agents, reconciles when tickets move to terminal states externally, and hot-reloads when you edit the workflow file.

See [`examples/WORKFLOW.md`](./examples/WORKFLOW.md) for a full config.

## Stack

- **Runtime:** [Bun](https://bun.sh)
- **Agent SDK:** [@anthropic-ai/claude-agent-sdk](https://www.npmjs.com/package/@anthropic-ai/claude-agent-sdk)
- **MCP:** [@modelcontextprotocol/sdk](https://www.npmjs.com/package/@modelcontextprotocol/sdk)
- **Config:** YAML + [Zod](https://zod.dev) validation
- **Memory:** SQLite (`bun:sqlite`) with FTS5
- **UI:** React + bundled by Bun, served via `Bun.serve`

## Examples

See [`examples/`](./examples):

- `code-review.yaml` — explore → parallel analysis (correctness / security / quality) → consolidated review
- `feature-scaffold.yaml` — plan → parallel backend + frontend → tests → integrate
- `research-report.yaml` — scope → parallel source fetch → cross-check → draft
- `plan-implement-review.yaml` — classic sequential pipeline with lint + test fan-out
- `parallel-tasks.yaml` — fan out type / lint / test fixes, summarise at the end
- `WORKFLOW.md` — serve-mode config for continuous ticket-driven runs

## Attribution

Originally developed by [Anthony Leiro](https://github.com/lenileiro) and [Onis Emem](https://github.com/oniso20) for multi-phase feature rollouts. Open-sourced here with the production-specific workflows stripped out.

## License

MIT — see [LICENSE](./LICENSE).
