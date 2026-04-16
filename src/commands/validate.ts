import { loadPipelineFromFile } from "../config/loader.js";
import { buildDag, printDag } from "../engine/dag.js";

export async function validateCommand(configPath: string): Promise<void> {
  try {
    const config = await loadPipelineFromFile(configPath);
    const dag = buildDag(config.stages);

    console.log(`\x1b[32mValid\x1b[0m: ${config.name}`);
    console.log(`Stages: ${config.stages.length}`);
    console.log();
    console.log(printDag(dag));

    // Check for artifact references
    const definedArtifacts = new Set(
      config.stages.filter((s) => s.artifact).map((s) => s.artifact!)
    );
    for (const stage of config.stages) {
      const refs = stage.prompt.matchAll(/\{\{artifacts\.(\w+)\}\}/g);
      for (const [, key] of refs) {
        if (!definedArtifacts.has(key)) {
          console.warn(
            `\n\x1b[33mWarning\x1b[0m: Stage "${stage.name}" references artifact "${key}" which is not defined by any stage`
          );
        }
      }
    }
  } catch (err) {
    console.error(
      `\x1b[31mInvalid\x1b[0m: ${err instanceof Error ? err.message : err}`
    );
    process.exit(1);
  }
}
