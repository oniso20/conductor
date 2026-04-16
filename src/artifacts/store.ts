export class ArtifactStore {
  private store = new Map<string, string>();

  set(key: string, value: string): void {
    this.store.set(key, value);
  }

  get(key: string): string | undefined {
    return this.store.get(key);
  }

  getAll(): Record<string, string> {
    return Object.fromEntries(this.store);
  }

  /**
   * Interpolate {{input}} and {{artifacts.key}} in a prompt template.
   */
  interpolate(template: string, input?: string): string {
    let result = template;

    // Replace {{input}}
    if (input !== undefined) {
      result = result.replaceAll("{{input}}", input);
    }

    // Replace {{artifacts.key}}
    result = result.replace(/\{\{artifacts\.(\w+)\}\}/g, (match, key) => {
      const value = this.store.get(key);
      if (value === undefined) {
        throw new Error(
          `Artifact "${key}" not found. Available: ${[...this.store.keys()].join(", ") || "(none)"}`
        );
      }
      return value;
    });

    return result;
  }
}
