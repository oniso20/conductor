import React, { useState, useEffect, useCallback } from "react";

type ValidationResult = {
  valid: boolean;
  error?: string;
  config?: {
    name: string;
    tracker: { type: string; projectId: string; activeStates: string[]; terminalStates: string[] };
    concurrency: { global: number };
    pollIntervalMs: number;
  };
};

export function WorkflowEditor() {
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/workflow")
      .then((res) => {
        if (res.ok) return res.text();
        throw new Error("No WORKFLOW.md found");
      })
      .then(setContent)
      .catch(() => setContent(""))
      .finally(() => setLoading(false));
  }, []);

  const handleValidate = useCallback(async () => {
    try {
      const res = await fetch("/api/workflow/validate", {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: content,
      });
      const result = await res.json();
      setValidation(result);
    } catch (err) {
      setValidation({
        valid: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }, [content]);

  const handleSave = useCallback(async () => {
    setSaving(true);
    setSaveMessage(null);
    try {
      const res = await fetch("/api/workflow", {
        method: "PUT",
        headers: { "Content-Type": "text/plain" },
        body: content,
      });
      if (res.ok) {
        setSaveMessage("Saved successfully");
        setTimeout(() => setSaveMessage(null), 3000);
      } else {
        const data = await res.json();
        setSaveMessage(`Error: ${data.error}`);
      }
    } catch (err) {
      setSaveMessage(`Error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSaving(false);
    }
  }, [content]);

  if (loading) return <p className="text-zinc-400 dark:text-zinc-500 text-center py-12">Loading...</p>;

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Workflow Editor</h2>
        <div className="flex items-center gap-2">
          {saveMessage && (
            <span
              className={`text-xs ${
                saveMessage.startsWith("Error") ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"
              }`}
            >
              {saveMessage}
            </span>
          )}
          <button
            onClick={handleValidate}
            className="px-3 py-1.5 text-xs font-medium rounded-md border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            Validate
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
          >
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        {/* Editor */}
        <div className="col-span-2">
          <textarea
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              setValidation(null);
            }}
            spellCheck={false}
            className="w-full h-[calc(100vh-200px)] bg-zinc-50 dark:bg-zinc-925 border border-zinc-200 dark:border-zinc-800 rounded-lg p-4 font-mono text-sm text-zinc-800 dark:text-zinc-200 resize-none focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600 scrollbar-thin"
            placeholder="Paste your WORKFLOW.md content here..."
          />
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          {/* Validation result */}
          {validation && (
            <div
              className={`border rounded-lg p-4 ${
                validation.valid
                  ? "border-emerald-300 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/5"
                  : "border-red-300 dark:border-red-500/30 bg-red-50 dark:bg-red-500/5"
              }`}
            >
              <p
                className={`text-sm font-medium mb-2 ${
                  validation.valid ? "text-emerald-700 dark:text-emerald-400" : "text-red-600 dark:text-red-400"
                }`}
              >
                {validation.valid ? "Valid" : "Invalid"}
              </p>
              {validation.error && (
                <p className="text-xs text-red-600 dark:text-red-300 font-mono whitespace-pre-wrap">
                  {validation.error}
                </p>
              )}
              {validation.config && (
                <div className="text-xs space-y-1 text-zinc-700 dark:text-zinc-300">
                  <p>
                    <span className="text-zinc-400 dark:text-zinc-500">Name:</span>{" "}
                    {validation.config.name}
                  </p>
                  <p>
                    <span className="text-zinc-400 dark:text-zinc-500">Tracker:</span>{" "}
                    {validation.config.tracker.type}
                  </p>
                  <p>
                    <span className="text-zinc-400 dark:text-zinc-500">Project:</span>{" "}
                    {validation.config.tracker.projectId}
                  </p>
                  <p>
                    <span className="text-zinc-400 dark:text-zinc-500">Active states:</span>{" "}
                    {validation.config.tracker.activeStates.join(", ")}
                  </p>
                  <p>
                    <span className="text-zinc-400 dark:text-zinc-500">Concurrency:</span>{" "}
                    {validation.config.concurrency.global}
                  </p>
                  <p>
                    <span className="text-zinc-400 dark:text-zinc-500">Poll interval:</span>{" "}
                    {validation.config.pollIntervalMs / 1000}s
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Help */}
          <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg p-4">
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
              Template Variables
            </p>
            <div className="text-xs space-y-1 font-mono text-zinc-400 dark:text-zinc-500">
              <p>{"{{ issue.identifier }}"}</p>
              <p>{"{{ issue.title }}"}</p>
              <p>{"{{ issue.description }}"}</p>
              <p>{"{{ issue.state }}"}</p>
              <p>{"{{ issue.labels }}"}</p>
              <p>{"{{ issue.assignee }}"}</p>
              <p>{"{{ issue.url }}"}</p>
              <p>{"{{ issue.branchName }}"}</p>
              <p>{"{{ env.VAR_NAME }}"}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
