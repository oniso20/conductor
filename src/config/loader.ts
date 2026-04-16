import { parse as parseYaml } from "yaml";
import { pipelineSchema } from "./schema.js";
import type { PipelineConfig } from "../types.js";

export function loadPipeline(yamlContent: string): PipelineConfig {
  const raw = parseYaml(yamlContent);
  const parsed = pipelineSchema.parse(raw);
  return parsed as PipelineConfig;
}

export async function loadPipelineFromFile(
  filePath: string
): Promise<PipelineConfig> {
  const file = Bun.file(filePath);
  if (!(await file.exists())) {
    throw new Error(`Pipeline file not found: ${filePath}`);
  }
  const content = await file.text();
  return loadPipeline(content);
}
