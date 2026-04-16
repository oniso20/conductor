import { parse as parseYaml } from "yaml";
import { workflowSchema } from "./schema.js";
import type { WorkflowConfig } from "../types.js";

export function parseWorkflow(content: string): WorkflowConfig {
  const match = content.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) {
    throw new Error(
      "WORKFLOW.md must have YAML frontmatter delimited by --- on its own line"
    );
  }

  const frontmatter = parseYaml(match[1]);
  const promptTemplate = match[2].trim();

  if (!promptTemplate) {
    throw new Error("WORKFLOW.md must have a prompt template after the frontmatter");
  }

  const validated = workflowSchema.parse(frontmatter);
  return { ...validated, promptTemplate };
}

export async function parseWorkflowFile(filePath: string): Promise<WorkflowConfig> {
  const content = await Bun.file(filePath).text();
  return parseWorkflow(content);
}

/**
 * Interpolate issue context variables into a prompt template.
 * Supports {{ issue.field }} and {{ env.VAR }} patterns.
 */
export function renderPrompt(template: string, issue: {
  id: string;
  identifier: string;
  title: string;
  description: string;
  state: string;
  labels: string[];
  assignee?: string;
  url: string;
  branchName?: string;
}): string {
  let result = template;

  // Replace {{ issue.field }} patterns
  result = result.replace(/\{\{\s*issue\.(\w+)\s*\}\}/g, (_match, field) => {
    switch (field) {
      case "id": return issue.id;
      case "identifier": return issue.identifier;
      case "title": return issue.title;
      case "description": return issue.description ?? "";
      case "state": return issue.state;
      case "labels": return issue.labels.join(", ");
      case "assignee": return issue.assignee ?? "unassigned";
      case "url": return issue.url;
      case "branchName": return issue.branchName ?? issue.identifier;
      default: return `{{ issue.${field} }}`;
    }
  });

  // Replace {{ env.VAR }} patterns
  result = result.replace(/\{\{\s*env\.(\w+)\s*\}\}/g, (_match, varName) => {
    return process.env[varName] ?? "";
  });

  return result;
}
