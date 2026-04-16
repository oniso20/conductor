import React, { useState, useCallback, useRef } from "react";
import { StatusBadge } from "../components/StatusBadge";

type Stage = {
  id: string;
  name: string;
  prompt: string;
  dependsOn: string[];
  artifact: string;
  model: string;
  permissionMode: string;
  tools: string[];
  maxTurns: string;
  maxBudgetUsd: string;
  worktree: boolean;
};

type Defaults = {
  model: string;
  permissionMode: string;
  tools: string[];
  maxTurns: string;
  maxBudgetUsd: string;
};

type RunStatus = {
  running: boolean;
  logs: string[];
  result: string | null;
  error: string | null;
};

const MODELS = ["claude-sonnet-4-6", "claude-opus-4-6", "claude-haiku-4-5-20251001"];
const PERMISSION_MODES = ["default", "acceptEdits", "bypassPermissions", "plan", "dontAsk"];
const ALL_TOOLS = ["Read", "Edit", "Write", "Bash", "Glob", "Grep", "Agent", "Skill"];

let stageCounter = 0;
function newStage(): Stage {
  stageCounter++;
  return {
    id: `s${stageCounter}`,
    name: "",
    prompt: "",
    dependsOn: [],
    artifact: "",
    model: "",
    permissionMode: "",
    tools: [],
    maxTurns: "",
    maxBudgetUsd: "",
    worktree: false,
  };
}

export function PipelineBuilder() {
  const [pipelineName, setPipelineName] = useState("my-pipeline");
  const [input, setInput] = useState("");
  const [defaults, setDefaults] = useState<Defaults>({
    model: "claude-sonnet-4-6",
    permissionMode: "acceptEdits",
    tools: ["Read", "Edit", "Bash", "Glob", "Grep"],
    maxTurns: "15",
    maxBudgetUsd: "2.00",
  });
  const [stages, setStages] = useState<Stage[]>([newStage()]);
  const [showYaml, setShowYaml] = useState(false);
  const [runStatus, setRunStatus] = useState<RunStatus>({
    running: false,
    logs: [],
    result: null,
    error: null,
  });
  const logsEndRef = useRef<HTMLDivElement>(null);

  const addStage = useCallback(() => {
    setStages((prev) => [...prev, newStage()]);
  }, []);

  const removeStage = useCallback((id: string) => {
    setStages((prev) => {
      const removed = prev.filter((s) => s.id !== id);
      // Clean up dependsOn references
      const removedName = prev.find((s) => s.id === id)?.name;
      if (removedName) {
        return removed.map((s) => ({
          ...s,
          dependsOn: s.dependsOn.filter((d) => d !== removedName),
        }));
      }
      return removed;
    });
  }, []);

  const updateStage = useCallback((id: string, updates: Partial<Stage>) => {
    setStages((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...updates } : s))
    );
  }, []);

  const generateYaml = useCallback(() => {
    const lines: string[] = [];
    lines.push(`name: "${pipelineName}"`);
    lines.push("");

    // Defaults
    lines.push("defaults:");
    if (defaults.model) lines.push(`  model: "${defaults.model}"`);
    if (defaults.permissionMode) lines.push(`  permissionMode: "${defaults.permissionMode}"`);
    if (defaults.maxTurns) lines.push(`  maxTurns: ${defaults.maxTurns}`);
    if (defaults.maxBudgetUsd) lines.push(`  maxBudgetUsd: ${defaults.maxBudgetUsd}`);
    if (defaults.tools.length > 0) {
      lines.push(`  tools: [${defaults.tools.map((t) => `"${t}"`).join(", ")}]`);
    }
    lines.push("");

    // Stages
    lines.push("stages:");
    for (const stage of stages) {
      if (!stage.name || !stage.prompt) continue;
      lines.push(`  - name: ${stage.name}`);
      if (stage.dependsOn.length > 0) {
        lines.push(`    dependsOn: [${stage.dependsOn.join(", ")}]`);
      }
      // Indent prompt properly
      lines.push("    prompt: |");
      for (const pline of stage.prompt.split("\n")) {
        lines.push(`      ${pline}`);
      }
      if (stage.artifact) lines.push(`    artifact: ${stage.artifact}`);
      if (stage.model) lines.push(`    model: "${stage.model}"`);
      if (stage.permissionMode) lines.push(`    permissionMode: "${stage.permissionMode}"`);
      if (stage.tools.length > 0) {
        lines.push(`    tools: [${stage.tools.map((t) => `"${t}"`).join(", ")}]`);
      }
      if (stage.maxTurns) lines.push(`    maxTurns: ${stage.maxTurns}`);
      if (stage.maxBudgetUsd) lines.push(`    maxBudgetUsd: ${stage.maxBudgetUsd}`);
      if (stage.worktree) lines.push(`    worktree: true`);
      lines.push("");
    }

    return lines.join("\n");
  }, [pipelineName, defaults, stages]);

  const handleRun = useCallback(async () => {
    const yaml = generateYaml();
    setRunStatus({ running: true, logs: [], result: null, error: null });
    setShowYaml(false);

    try {
      const res = await fetch("/api/pipeline/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ yaml, input }),
      });

      if (!res.ok) {
        const data = await res.json();
        setRunStatus((prev) => ({
          ...prev,
          running: false,
          error: data.error ?? `HTTP ${res.status}`,
        }));
        return;
      }

      // Stream the response
      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      if (!reader) {
        setRunStatus((prev) => ({ ...prev, running: false, error: "No response body" }));
        return;
      }

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value);
        // Parse SSE-style events
        for (const line of text.split("\n")) {
          if (!line.startsWith("data: ")) continue;
          try {
            const event = JSON.parse(line.slice(6));
            if (event.type === "log") {
              setRunStatus((prev) => ({
                ...prev,
                logs: [...prev.logs, event.message],
              }));
            } else if (event.type === "result") {
              setRunStatus((prev) => ({
                ...prev,
                running: false,
                result: event.success ? "Pipeline completed successfully" : "Pipeline failed",
                error: event.success ? null : event.error ?? "Unknown error",
              }));
            } else if (event.type === "stage") {
              setRunStatus((prev) => ({
                ...prev,
                logs: [
                  ...prev.logs,
                  `[${event.name}] ${event.status}${event.costUsd ? ` ($${event.costUsd.toFixed(2)})` : ""}`,
                ],
              }));
            }
          } catch {
            // Non-JSON line, just append as log
            if (line.trim()) {
              setRunStatus((prev) => ({
                ...prev,
                logs: [...prev.logs, line],
              }));
            }
          }
        }
      }
    } catch (err) {
      setRunStatus((prev) => ({
        ...prev,
        running: false,
        error: err instanceof Error ? err.message : String(err),
      }));
    }
  }, [generateYaml, input]);

  const stageNames = stages.filter((s) => s.name).map((s) => s.name);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Pipeline Builder</h2>
        <div className="flex gap-2">
          <button
            onClick={() => setShowYaml(!showYaml)}
            className="px-3 py-1.5 text-xs font-medium rounded-md border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            {showYaml ? "Hide YAML" : "View YAML"}
          </button>
          <button
            onClick={handleRun}
            disabled={runStatus.running || stages.every((s) => !s.name || !s.prompt)}
            className="px-4 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {runStatus.running ? "Running..." : "Run Pipeline"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-6">
        {/* Left: Builder */}
        <div className="col-span-2 space-y-4">
          {/* Pipeline name + input */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg p-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 dark:text-zinc-500 mb-1">Pipeline Name</label>
                <input
                  type="text"
                  value={pipelineName}
                  onChange={(e) => setPipelineName(e.target.value)}
                  className="w-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded px-3 py-1.5 text-sm text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-500"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 dark:text-zinc-500 mb-1">
                  Input <span className="text-zinc-400 dark:text-zinc-600">({"{{input}}"} in prompts)</span>
                </label>
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="What should this pipeline do?"
                  className="w-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded px-3 py-1.5 text-sm text-zinc-800 dark:text-zinc-200 placeholder-zinc-400 dark:placeholder-zinc-600 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-500"
                />
              </div>
            </div>
          </div>

          {/* Defaults */}
          <details className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg">
            <summary className="px-4 py-3 text-sm font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer hover:text-zinc-900 dark:hover:text-zinc-100">
              Defaults
            </summary>
            <div className="px-4 pb-4 grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 dark:text-zinc-500 mb-1">Model</label>
                <select
                  value={defaults.model}
                  onChange={(e) => setDefaults({ ...defaults, model: e.target.value })}
                  className="w-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded px-2 py-1.5 text-sm text-zinc-800 dark:text-zinc-200 focus:outline-none"
                >
                  {MODELS.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 dark:text-zinc-500 mb-1">Permission Mode</label>
                <select
                  value={defaults.permissionMode}
                  onChange={(e) => setDefaults({ ...defaults, permissionMode: e.target.value })}
                  className="w-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded px-2 py-1.5 text-sm text-zinc-800 dark:text-zinc-200 focus:outline-none"
                >
                  {PERMISSION_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 dark:text-zinc-500 mb-1">Max Turns</label>
                <input
                  type="number"
                  value={defaults.maxTurns}
                  onChange={(e) => setDefaults({ ...defaults, maxTurns: e.target.value })}
                  className="w-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded px-2 py-1.5 text-sm text-zinc-800 dark:text-zinc-200 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 dark:text-zinc-500 mb-1">Budget ($)</label>
                <input
                  type="number"
                  step="0.50"
                  value={defaults.maxBudgetUsd}
                  onChange={(e) => setDefaults({ ...defaults, maxBudgetUsd: e.target.value })}
                  className="w-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded px-2 py-1.5 text-sm text-zinc-800 dark:text-zinc-200 focus:outline-none"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs text-zinc-400 dark:text-zinc-500 mb-1">Tools</label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_TOOLS.map((tool) => (
                    <button
                      key={tool}
                      onClick={() =>
                        setDefaults({
                          ...defaults,
                          tools: defaults.tools.includes(tool)
                            ? defaults.tools.filter((t) => t !== tool)
                            : [...defaults.tools, tool],
                        })
                      }
                      className={`px-2 py-0.5 rounded text-xs font-medium border transition-colors ${
                        defaults.tools.includes(tool)
                          ? "bg-blue-100 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-300 dark:border-blue-500/30"
                          : "bg-zinc-100 dark:bg-zinc-800 text-zinc-400 dark:text-zinc-500 border-zinc-300 dark:border-zinc-700 hover:text-zinc-700 dark:hover:text-zinc-300"
                      }`}
                    >
                      {tool}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </details>

          {/* Stages */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-zinc-500 dark:text-zinc-400">Stages</h3>
              <button
                onClick={addStage}
                className="px-3 py-1 text-xs font-medium rounded-md border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                + Add Stage
              </button>
            </div>

            {stages.map((stage, index) => (
              <StageEditor
                key={stage.id}
                stage={stage}
                index={index}
                stageNames={stageNames}
                onUpdate={(updates) => updateStage(stage.id, updates)}
                onRemove={() => removeStage(stage.id)}
                canRemove={stages.length > 1}
              />
            ))}
          </div>
        </div>

        {/* Right: YAML preview / Run output */}
        <div className="space-y-4">
          {showYaml && (
            <div className="bg-zinc-50 dark:bg-zinc-925 border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
              <div className="px-3 py-2 border-b border-zinc-200 dark:border-zinc-800">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Generated YAML</span>
              </div>
              <pre className="p-3 text-xs font-mono text-zinc-700 dark:text-zinc-300 overflow-auto max-h-96 scrollbar-thin whitespace-pre-wrap">
                {generateYaml()}
              </pre>
            </div>
          )}

          {/* DAG Preview */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg p-4">
            <h4 className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-3">Pipeline DAG</h4>
            <DagPreview stages={stages} />
          </div>

          {/* Run output */}
          {(runStatus.running || runStatus.logs.length > 0 || runStatus.result || runStatus.error) && (
            <div className="bg-zinc-50 dark:bg-zinc-925 border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
              <div className="px-3 py-2 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Run Output</span>
                {runStatus.running && (
                  <span className="text-xs text-blue-700 dark:text-blue-400 animate-pulse">Running...</span>
                )}
                {runStatus.result && !runStatus.error && (
                  <StatusBadge status="completed" />
                )}
                {runStatus.error && <StatusBadge status="failed" />}
              </div>
              <div className="max-h-80 overflow-y-auto scrollbar-thin p-2 font-mono text-xs">
                {runStatus.logs.map((log, i) => (
                  <div key={i} className="py-0.5 text-zinc-700 dark:text-zinc-300">{log}</div>
                ))}
                {runStatus.error && (
                  <div className="py-1 text-red-600 dark:text-red-400">{runStatus.error}</div>
                )}
                <div ref={logsEndRef} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StageEditor({
  stage,
  index,
  stageNames,
  onUpdate,
  onRemove,
  canRemove,
}: {
  stage: Stage;
  index: number;
  stageNames: string[];
  onUpdate: (updates: Partial<Stage>) => void;
  onRemove: () => void;
  canRemove: boolean;
}) {
  const [expanded, setExpanded] = useState(true);
  const otherNames = stageNames.filter((n) => n !== stage.name);

  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
      {/* Header */}
      <div
        className="flex items-center justify-between px-4 py-2.5 cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800/30"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center gap-2">
          <span className="text-xs text-zinc-400 dark:text-zinc-600 font-mono w-5">{index + 1}</span>
          <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            {stage.name || `Stage ${index + 1}`}
          </span>
          {stage.artifact && (
            <span className="px-1.5 py-0.5 bg-emerald-100 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 rounded text-xs border border-emerald-300 dark:border-emerald-500/20">
              {stage.artifact}
            </span>
          )}
          {stage.dependsOn.length > 0 && (
            <span className="text-xs text-zinc-400 dark:text-zinc-500">
              depends on: {stage.dependsOn.join(", ")}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {canRemove && (
            <button
              onClick={(e) => { e.stopPropagation(); onRemove(); }}
              className="text-zinc-400 dark:text-zinc-600 hover:text-red-600 dark:hover:text-red-400 text-xs px-1"
            >
              Remove
            </button>
          )}
          <span className="text-zinc-400 dark:text-zinc-600 text-xs">{expanded ? "▼" : "▶"}</span>
        </div>
      </div>

      {expanded && (
        <div className="px-4 pb-4 space-y-3 border-t border-zinc-200 dark:border-zinc-800/50 pt-3">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-zinc-400 dark:text-zinc-500 mb-1">Name *</label>
              <input
                type="text"
                value={stage.name}
                onChange={(e) => onUpdate({ name: e.target.value.replace(/\s+/g, "-").toLowerCase() })}
                placeholder="plan"
                className="w-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded px-2 py-1.5 text-sm text-zinc-800 dark:text-zinc-200 placeholder-zinc-400 dark:placeholder-zinc-600 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-500"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 dark:text-zinc-500 mb-1">Artifact Output</label>
              <input
                type="text"
                value={stage.artifact}
                onChange={(e) => onUpdate({ artifact: e.target.value })}
                placeholder="planOutput"
                className="w-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded px-2 py-1.5 text-sm text-zinc-800 dark:text-zinc-200 placeholder-zinc-400 dark:placeholder-zinc-600 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-500"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 dark:text-zinc-500 mb-1">Depends On</label>
              <div className="flex flex-wrap gap-1">
                {otherNames.length === 0 ? (
                  <span className="text-xs text-zinc-400 dark:text-zinc-600 py-1">No other stages</span>
                ) : (
                  otherNames.map((name) => (
                    <button
                      key={name}
                      onClick={() =>
                        onUpdate({
                          dependsOn: stage.dependsOn.includes(name)
                            ? stage.dependsOn.filter((d) => d !== name)
                            : [...stage.dependsOn, name],
                        })
                      }
                      className={`px-2 py-0.5 rounded text-xs font-medium border transition-colors ${
                        stage.dependsOn.includes(name)
                          ? "bg-purple-100 dark:bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-300 dark:border-purple-500/30"
                          : "bg-zinc-100 dark:bg-zinc-800 text-zinc-400 dark:text-zinc-500 border-zinc-300 dark:border-zinc-700 hover:text-zinc-700 dark:hover:text-zinc-300"
                      }`}
                    >
                      {name}
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs text-zinc-400 dark:text-zinc-500 mb-1">Prompt *</label>
            <textarea
              value={stage.prompt}
              onChange={(e) => onUpdate({ prompt: e.target.value })}
              placeholder="What should this stage do?&#10;&#10;Use {{input}} for pipeline input&#10;Use {{artifacts.name}} for upstream outputs"
              rows={4}
              className="w-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded px-3 py-2 text-sm text-zinc-800 dark:text-zinc-200 placeholder-zinc-400 dark:placeholder-zinc-600 resize-y focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-500 font-mono"
            />
          </div>

          {/* Overrides */}
          <details className="text-xs">
            <summary className="text-zinc-400 dark:text-zinc-500 cursor-pointer hover:text-zinc-700 dark:hover:text-zinc-300 py-1">
              Stage overrides (model, tools, budget...)
            </summary>
            <div className="grid grid-cols-4 gap-3 pt-2">
              <div>
                <label className="block text-zinc-400 dark:text-zinc-500 mb-1">Model</label>
                <select
                  value={stage.model}
                  onChange={(e) => onUpdate({ model: e.target.value })}
                  className="w-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded px-2 py-1 text-zinc-800 dark:text-zinc-200 focus:outline-none"
                >
                  <option value="">Default</option>
                  {MODELS.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-zinc-400 dark:text-zinc-500 mb-1">Permission</label>
                <select
                  value={stage.permissionMode}
                  onChange={(e) => onUpdate({ permissionMode: e.target.value })}
                  className="w-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded px-2 py-1 text-zinc-800 dark:text-zinc-200 focus:outline-none"
                >
                  <option value="">Default</option>
                  {PERMISSION_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-zinc-400 dark:text-zinc-500 mb-1">Max Turns</label>
                <input
                  type="number"
                  value={stage.maxTurns}
                  onChange={(e) => onUpdate({ maxTurns: e.target.value })}
                  placeholder="Default"
                  className="w-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded px-2 py-1 text-zinc-800 dark:text-zinc-200 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-zinc-400 dark:text-zinc-500 mb-1">Budget ($)</label>
                <input
                  type="number"
                  step="0.50"
                  value={stage.maxBudgetUsd}
                  onChange={(e) => onUpdate({ maxBudgetUsd: e.target.value })}
                  placeholder="Default"
                  className="w-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded px-2 py-1 text-zinc-800 dark:text-zinc-200 focus:outline-none"
                />
              </div>
              <div className="col-span-3">
                <label className="block text-zinc-400 dark:text-zinc-500 mb-1">Tools override</label>
                <div className="flex flex-wrap gap-1">
                  {ALL_TOOLS.map((tool) => (
                    <button
                      key={tool}
                      onClick={() =>
                        onUpdate({
                          tools: stage.tools.includes(tool)
                            ? stage.tools.filter((t) => t !== tool)
                            : [...stage.tools, tool],
                        })
                      }
                      className={`px-2 py-0.5 rounded font-medium border transition-colors ${
                        stage.tools.includes(tool)
                          ? "bg-blue-100 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-300 dark:border-blue-500/30"
                          : "bg-zinc-100 dark:bg-zinc-800 text-zinc-400 dark:text-zinc-500 border-zinc-300 dark:border-zinc-700 hover:text-zinc-700 dark:hover:text-zinc-300"
                      }`}
                    >
                      {tool}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={stage.worktree}
                  onChange={(e) => onUpdate({ worktree: e.target.checked })}
                  className="rounded bg-zinc-100 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700"
                />
                <label className="text-zinc-500 dark:text-zinc-400">Worktree</label>
              </div>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}

function DagPreview({ stages }: { stages: Stage[] }) {
  const validStages = stages.filter((s) => s.name);
  if (validStages.length === 0) {
    return <p className="text-xs text-zinc-400 dark:text-zinc-600">Add stages to see the DAG</p>;
  }

  // Build layers using topological sort
  const layers: string[][] = [];
  const placed = new Set<string>();
  const stageMap = new Map(validStages.map((s) => [s.name, s]));

  let remaining = [...validStages];
  let safety = 0;
  while (remaining.length > 0 && safety < 20) {
    safety++;
    const layer: string[] = [];
    const nextRemaining: Stage[] = [];

    for (const stage of remaining) {
      const deps = stage.dependsOn.filter((d) => stageMap.has(d));
      if (deps.every((d) => placed.has(d))) {
        layer.push(stage.name);
      } else {
        nextRemaining.push(stage);
      }
    }

    if (layer.length === 0) {
      // Remaining stages have unresolvable deps
      for (const s of nextRemaining) layer.push(s.name);
      nextRemaining.length = 0;
    }

    layers.push(layer);
    for (const name of layer) placed.add(name);
    remaining = nextRemaining;
  }

  return (
    <div className="space-y-2">
      {layers.map((layer, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="text-xs text-zinc-400 dark:text-zinc-600 w-3 shrink-0">{i + 1}</span>
          <div className="flex gap-1.5 flex-wrap">
            {layer.map((name) => (
              <span
                key={name}
                className="px-2 py-1 bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded text-xs font-mono text-zinc-700 dark:text-zinc-300"
              >
                {name}
              </span>
            ))}
          </div>
          {layer.length > 1 && (
            <span className="text-xs text-zinc-400 dark:text-zinc-600 ml-1">parallel</span>
          )}
        </div>
      ))}
    </div>
  );
}
