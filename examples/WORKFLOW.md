---
name: example-project
tracker:
  type: linear
  projectId: "your-project-id"
  activeStates: ["Todo", "In Progress"]
  terminalStates: ["Done", "Cancelled"]

hooks:
  after_create: |
    git clone --depth=1 "$REPO_URL" .
    git checkout -b "$ISSUE_IDENTIFIER"
  before_run: |
    git fetch origin main
    git rebase origin/main || git rebase --abort
  after_run: |
    git add -A
    git diff --cached --quiet || git commit -m "$ISSUE_IDENTIFIER: automated changes"
    git push -u origin "$ISSUE_IDENTIFIER" --force-with-lease

agent:
  model: claude-sonnet-4-6
  permissionMode: bypassPermissions
  maxTurns: 30
  maxBudgetUsd: 5.00
  tools: [Read, Edit, Bash, Glob, Grep, Write]
  effort: high

concurrency:
  global: 4
  perState:
    Todo: 2
    "In Progress": 3

retry:
  maxAttempts: 3
  baseDelayMs: 10000
  maxDelayMs: 120000

stall:
  timeoutMs: 300000

pollIntervalMs: 30000
workspacesDir: .conductor/workspaces
---
You are an autonomous software engineer working on issue {{ issue.identifier }}.

## Task
**{{ issue.title }}**

## Description
{{ issue.description }}

## Labels
{{ issue.labels }}

## Instructions
1. Read the codebase to understand the relevant code and existing patterns
2. Implement the changes described in the issue
3. Write or update tests for your changes
4. Run existing tests to make sure nothing is broken
5. If you create a branch, ensure all changes are committed

## Guidelines
- Follow existing code conventions and patterns
- Write clean, well-tested code
- Keep changes focused on the issue scope
- If the issue is unclear, implement your best interpretation and document assumptions
