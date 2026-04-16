import type { IssueTracker, TrackerConfig } from "../types.js";
import { LinearTracker } from "./linear.js";

export function createTracker(config: TrackerConfig): IssueTracker {
  switch (config.type) {
    case "linear":
      return new LinearTracker(config);
    case "github":
      throw new Error(
        "GitHub Issues tracker is not yet implemented. Use Linear for now."
      );
    default:
      throw new Error(`Unknown tracker type: ${config.type}`);
  }
}
