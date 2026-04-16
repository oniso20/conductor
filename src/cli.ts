#!/usr/bin/env bun
import { parseArgs } from "node:util";
import { runCommand } from "./commands/run.js";
import { validateCommand } from "./commands/validate.js";
import { memoryCommand, MEMORY_USAGE } from "./commands/memory.js";
import { serveCommand } from "./commands/serve.js";
import { uiCommand } from "./commands/ui.js";
import { resolve } from "node:path";

const USAGE = `
Usage: conductor <command> [args] [options]

Commands:
  run <config.yaml>       Execute a pipeline
  serve [WORKFLOW.md]     Run continuous ticket-driven orchestration
  ui                      Start the web dashboard
  validate <config.yaml>  Validate config without running
  memory <subcommand>     Manage project memory (list|search|stats|prune|clear)

Options:
  -i, --input <text>      Input text (interpolated as {{input}} in prompts)
  -c, --concurrency <n>   Max parallel agents (default: 4)
  -v, --verbose           Show full agent streaming output
  --dry-run               Print execution plan without running
  --cwd <dir>             Working directory (default: .)
  --budget <usd>          Pipeline budget cap in USD
  -h, --help              Show this help
`.trim();

function main() {
  const { values, positionals } = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      input: { type: "string", short: "i" },
      concurrency: { type: "string", short: "c" },
      verbose: { type: "boolean", short: "v", default: false },
      "dry-run": { type: "boolean", default: false },
      cwd: { type: "string" },
      budget: { type: "string" },
      port: { type: "string", short: "p" },
      ui: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
      category: { type: "string" },
      limit: { type: "string" },
      "older-than": { type: "string" },
      unused: { type: "boolean", default: false },
      confirm: { type: "boolean", default: false },
    },
    allowPositionals: true,
  });

  if (values.help || positionals.length === 0) {
    console.log(USAGE);
    process.exit(0);
  }

  const [command, ...rest] = positionals;
  const cwdResolved = values.cwd ? resolve(values.cwd) : process.cwd();

  switch (command) {
    case "validate": {
      const configPath = rest[0];
      if (!configPath) {
        console.error("Error: config file path required");
        process.exit(1);
      }
      return validateCommand(resolve(configPath));
    }

    case "run": {
      const configPath = rest[0];
      if (!configPath) {
        console.error("Error: config file path required");
        process.exit(1);
      }
      return runCommand(resolve(configPath), {
        input: values.input,
        dryRun: values["dry-run"]!,
        concurrency: values.concurrency ? parseInt(values.concurrency, 10) : 4,
        verbose: values.verbose!,
        cwd: cwdResolved,
        budgetUsd: values.budget ? parseFloat(values.budget) : undefined,
      });
    }

    case "serve": {
      const workflowPath = rest[0] ?? "WORKFLOW.md";
      return serveCommand(workflowPath, {
        verbose: values.verbose!,
        cwd: cwdResolved,
        ui: values.ui,
        port: values.port ? parseInt(values.port, 10) : undefined,
      });
    }

    case "ui": {
      return uiCommand({
        port: values.port ? parseInt(values.port, 10) : 3141,
        cwd: cwdResolved,
        workflowPath: rest[0],
      });
    }

    case "memory": {
      const subcommand = rest[0];
      if (!subcommand || values.help) {
        console.log(MEMORY_USAGE);
        process.exit(0);
      }
      // For search, the query is the remaining positionals
      const query = rest.slice(1).join(" ") || undefined;
      return memoryCommand(subcommand, {
        cwd: cwdResolved,
        query,
        category: values.category,
        limit: values.limit ? parseInt(values.limit, 10) : undefined,
        olderThan: values["older-than"]
          ? parseInt(values["older-than"], 10)
          : undefined,
        unused: values.unused,
        confirm: values.confirm,
      });
    }

    default:
      console.error(`Unknown command: ${command}`);
      console.log(USAGE);
      process.exit(1);
  }
}

main();
