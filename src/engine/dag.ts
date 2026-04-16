import type { StageConfig } from "../types.js";

export type DagNode = {
  name: string;
  stage: StageConfig;
  edges: string[]; // nodes that depend on this one
  inDegree: number;
};

export type Dag = {
  nodes: Map<string, DagNode>;
  layers: string[][];
};

export function buildDag(stages: StageConfig[]): Dag {
  const nodes = new Map<string, DagNode>();

  // Create nodes
  for (const stage of stages) {
    if (nodes.has(stage.name)) {
      throw new Error(`Duplicate stage name: "${stage.name}"`);
    }
    nodes.set(stage.name, {
      name: stage.name,
      stage,
      edges: [],
      inDegree: 0,
    });
  }

  // Build edges from dependsOn
  for (const stage of stages) {
    for (const dep of stage.dependsOn) {
      const depNode = nodes.get(dep);
      if (!depNode) {
        throw new Error(
          `Stage "${stage.name}" depends on unknown stage "${dep}"`
        );
      }
      depNode.edges.push(stage.name);
      nodes.get(stage.name)!.inDegree++;
    }
  }

  // Kahn's algorithm for topological sort + layer extraction
  const layers: string[][] = [];
  const inDegrees = new Map<string, number>();
  for (const [name, node] of nodes) {
    inDegrees.set(name, node.inDegree);
  }

  let remaining = nodes.size;

  while (remaining > 0) {
    // Collect all nodes with in-degree 0
    const layer: string[] = [];
    for (const [name, deg] of inDegrees) {
      if (deg === 0) {
        layer.push(name);
      }
    }

    if (layer.length === 0) {
      const cycleNodes = [...inDegrees.keys()].join(", ");
      throw new Error(`Cycle detected in pipeline stages: ${cycleNodes}`);
    }

    // Remove this layer's nodes and decrement dependents
    for (const name of layer) {
      inDegrees.delete(name);
      for (const dependent of nodes.get(name)!.edges) {
        if (inDegrees.has(dependent)) {
          inDegrees.set(dependent, inDegrees.get(dependent)! - 1);
        }
      }
    }

    layers.push(layer);
    remaining -= layer.length;
  }

  return { nodes, layers };
}

export function printDag(dag: Dag): string {
  const lines: string[] = [];
  for (let i = 0; i < dag.layers.length; i++) {
    const layer = dag.layers[i];
    const parallel = layer.length > 1 ? " (parallel)" : "";
    const stageLabels = layer.map((name) => {
      const skill = dag.nodes.get(name)?.stage.skill;
      return skill ? `${name} (/${skill})` : name;
    });
    lines.push(`Layer ${i + 1}${parallel}: ${stageLabels.join(", ")}`);
  }
  return lines.join("\n");
}
