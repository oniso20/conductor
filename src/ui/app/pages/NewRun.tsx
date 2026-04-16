import React, { useState, useRef, useCallback, useEffect } from "react";

const MODELS = ["claude-sonnet-4-6", "claude-opus-4-6", "claude-haiku-4-5-20251001"];
const PERMISSION_MODES = ["default", "acceptEdits", "bypassPermissions", "plan", "dontAsk"];
const ALL_TOOLS = ["Read", "Edit", "Write", "Bash", "Glob", "Grep", "Agent", "Skill"];

type Template = "single" | "plan-implement" | "plan-implement-review";

type RunStage = { name: string; status: "pending" | "running" | "done" };

type RunResult = {
  cost?: number;
  turns?: number;
  duration?: number;
  text?: string;
};

export function NewRun() {
  const [prompt, setPrompt] = useState("");
  const [template, setTemplate] = useState<Template>("single");
  const [configOpen, setConfigOpen] = useState(false);
  const [model, setModel] = useState(MODELS[0]);
  const [permissionMode, setPermissionMode] = useState(PERMISSION_MODES[0]);
  const [enabledTools, setEnabledTools] = useState<Set<string>>(new Set(ALL_TOOLS));
  const [maxTurns, setMaxTurns] = useState(25);
  const [budget, setBudget] = useState(5.0);

  const [running, setRunning] = useState(false);
  const [stages, setStages] = useState<RunStage[]>([]);
  const [streamLines, setStreamLines] = useState<string[]>([]);
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const outputRef = useRef<HTMLDivElement>(null);
  const startTimeRef = useRef<number>(0);

  // Auto-scroll output
  useEffect(() => {
    if (outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [streamLines]);

  const toggleTool = (tool: string) => {
    setEnabledTools((prev) => {
      const next = new Set(prev);
      if (next.has(tool)) next.delete(tool);
      else next.add(tool);
      return next;
    });
  };

  const handleSubmit = useCallback(async () => {
    if (!prompt.trim() || running) return;

    setRunning(true);
    setStreamLines([]);
    setStages([]);
    setResult(null);
    setError(null);
    startTimeRef.current = Date.now();

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch("/api/prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: prompt.trim(),
          template,
          model,
          permissionMode,
          tools: Array.from(enabledTools),
          maxTurns,
          budget,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error(`${res.status} ${res.statusText}`);
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response body");

      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6).trim();
          if (!data || data === "[DONE]") continue;

          try {
            const event = JSON.parse(data);

            switch (event.type) {
              case "pipeline":
                setStages(
                  (event.stages ?? []).map((name: string) => ({
                    name,
                    status: "pending" as const,
                  })),
                );
                break;
              case "stage":
                setStages((prev) =>
                  prev.map((s) =>
                    s.name === event.name ? { ...s, status: event.status ?? "done" } : s,
                  ),
                );
                break;
              case "output":
              case "text":
                setStreamLines((prev) => [...prev, event.text ?? event.content ?? ""]);
                break;
              case "result":
                setResult({
                  cost: event.totalCostUsd ?? event.cost,
                  turns: event.turnCount ?? event.turns,
                  duration: Date.now() - startTimeRef.current,
                  text: event.text,
                });
                break;
              case "error":
                setError(event.message ?? "Unknown error");
                break;
            }
          } catch {}
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  }, [prompt, template, model, permissionMode, enabledTools, maxTurns, budget, running]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      handleSubmit();
    }
  };

  const templateOptions: { key: Template; label: string }[] = [
    { key: "single", label: "Single Agent" },
    { key: "plan-implement", label: "Plan + Implement" },
    { key: "plan-implement-review", label: "Plan + Implement + Review" },
  ];

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-5">
      <h1 className="text-lg font-semibold text-zinc-100">New Run</h1>

      {/* Prompt area */}
      <div className="glass rounded-xl overflow-hidden">
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={6}
          disabled={running}
          placeholder="Describe what you want the agent to do..."
          className="w-full bg-transparent text-sm text-zinc-200 placeholder-zinc-600 px-5 py-4 resize-none focus:outline-none disabled:opacity-50"
        />

        {/* Template pills */}
        <div className="px-5 pb-4 flex items-center gap-2 flex-wrap">
          {templateOptions.map((opt) => (
            <button
              key={opt.key}
              onClick={() => setTemplate(opt.key)}
              disabled={running}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors disabled:opacity-50 ${
                template === opt.key
                  ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                  : "text-zinc-500 border-zinc-800 hover:border-zinc-700 hover:text-zinc-400"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Collapsible config */}
      <div className="glass rounded-xl overflow-hidden">
        <button
          onClick={() => setConfigOpen(!configOpen)}
          className="w-full px-5 py-3 flex items-center justify-between text-xs text-zinc-400 hover:text-zinc-300 transition-colors"
        >
          <span className="font-medium">Configuration</span>
          <svg
            className={`w-4 h-4 transition-transform ${configOpen ? "rotate-180" : ""}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </button>

        {configOpen && (
          <div className="px-5 pb-5 space-y-4 border-t border-zinc-800/50 pt-4">
            {/* Model */}
            <div>
              <label className="block text-[10px] uppercase tracking-wider text-zinc-600 mb-1.5">Model</label>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                disabled={running}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-md px-3 py-1.5 text-xs text-zinc-300 focus:outline-none focus:border-emerald-500/50 disabled:opacity-50"
              >
                {MODELS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            {/* Permission mode */}
            <div>
              <label className="block text-[10px] uppercase tracking-wider text-zinc-600 mb-1.5">Permission Mode</label>
              <select
                value={permissionMode}
                onChange={(e) => setPermissionMode(e.target.value)}
                disabled={running}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-md px-3 py-1.5 text-xs text-zinc-300 focus:outline-none focus:border-emerald-500/50 disabled:opacity-50"
              >
                {PERMISSION_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            {/* Tools */}
            <div>
              <label className="block text-[10px] uppercase tracking-wider text-zinc-600 mb-1.5">Tools</label>
              <div className="flex flex-wrap gap-2">
                {ALL_TOOLS.map((tool) => (
                  <button
                    key={tool}
                    onClick={() => toggleTool(tool)}
                    disabled={running}
                    className={`px-2.5 py-1 rounded-md text-xs font-mono border transition-colors disabled:opacity-50 ${
                      enabledTools.has(tool)
                        ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                        : "text-zinc-600 border-zinc-800 hover:border-zinc-700"
                    }`}
                  >
                    {tool}
                  </button>
                ))}
              </div>
            </div>

            {/* Max turns + budget */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-zinc-600 mb-1.5">Max Turns</label>
                <input
                  type="number"
                  value={maxTurns}
                  onChange={(e) => setMaxTurns(Number(e.target.value))}
                  disabled={running}
                  min={1}
                  max={200}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-md px-3 py-1.5 text-xs text-zinc-300 font-mono focus:outline-none focus:border-emerald-500/50 disabled:opacity-50"
                />
              </div>
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-zinc-600 mb-1.5">Budget ($)</label>
                <input
                  type="number"
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                  disabled={running}
                  min={0.1}
                  step={0.5}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-md px-3 py-1.5 text-xs text-zinc-300 font-mono focus:outline-none focus:border-emerald-500/50 disabled:opacity-50"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Submit */}
      <button
        onClick={handleSubmit}
        disabled={running || !prompt.trim()}
        className="w-full py-3 rounded-xl text-sm font-medium transition-all disabled:opacity-40 disabled:cursor-not-allowed"
        style={{
          backgroundColor: running || !prompt.trim() ? "#27272a" : "#10a37f",
          color: running || !prompt.trim() ? "#71717a" : "#fff",
        }}
      >
        {running ? "Running..." : "Start Run"}
        {!running && <span className="text-xs ml-2 opacity-60">Cmd+Enter</span>}
      </button>

      {/* Pipeline stages */}
      {stages.length > 0 && (
        <div className="flex items-center gap-3 px-1">
          {stages.map((stage, i) => (
            <div key={i} className="flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full ${
                  stage.status === "done"
                    ? "bg-emerald-400"
                    : stage.status === "running"
                      ? "bg-blue-400 animate-pulse"
                      : "bg-zinc-700"
                }`}
              />
              <span
                className={`text-xs font-medium ${
                  stage.status === "done"
                    ? "text-emerald-400"
                    : stage.status === "running"
                      ? "text-blue-400"
                      : "text-zinc-600"
                }`}
              >
                {stage.name}
              </span>
              {i < stages.length - 1 && <span className="text-zinc-700 text-xs">&rarr;</span>}
            </div>
          ))}
        </div>
      )}

      {/* Streaming output */}
      {(streamLines.length > 0 || running) && (
        <div className="glass rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-zinc-800/50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
              </div>
              <span className="text-xs text-zinc-500 font-mono ml-2">output</span>
            </div>
            {running && (
              <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            )}
          </div>
          <div
            ref={outputRef}
            className="max-h-96 overflow-y-auto scrollbar-thin p-4"
            style={{ backgroundColor: "rgba(9, 9, 11, 0.8)" }}
          >
            {streamLines.length === 0 ? (
              <div className="text-zinc-600 text-xs font-mono">Waiting for output...</div>
            ) : (
              <pre className="text-xs font-mono leading-relaxed whitespace-pre-wrap break-words">
                {streamLines.map((line, i) => (
                  <div key={i} className="text-zinc-300 hover:text-zinc-100 transition-colors">
                    {line}
                  </div>
                ))}
              </pre>
            )}
          </div>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="glass rounded-xl px-5 py-4 border border-red-500/20">
          <p className="text-xs font-medium text-red-400 mb-1">Error</p>
          <p className="text-xs text-red-300 font-mono">{error}</p>
        </div>
      )}

      {/* Result card */}
      {result && (
        <div className="glass rounded-xl px-5 py-4 border border-emerald-500/20">
          <p className="text-xs font-medium text-emerald-400 mb-3">Run Complete</p>
          <div className="grid grid-cols-3 gap-4">
            {result.cost != null && (
              <div>
                <dt className="text-[10px] uppercase tracking-wider text-zinc-600 mb-0.5">Cost</dt>
                <dd className="text-sm text-zinc-200 font-mono tabular-nums">${result.cost.toFixed(2)}</dd>
              </div>
            )}
            {result.turns != null && (
              <div>
                <dt className="text-[10px] uppercase tracking-wider text-zinc-600 mb-0.5">Turns</dt>
                <dd className="text-sm text-zinc-200 font-mono tabular-nums">{result.turns}</dd>
              </div>
            )}
            {result.duration != null && (
              <div>
                <dt className="text-[10px] uppercase tracking-wider text-zinc-600 mb-0.5">Duration</dt>
                <dd className="text-sm text-zinc-200 font-mono tabular-nums">
                  {Math.round(result.duration / 1000)}s
                </dd>
              </div>
            )}
          </div>
          {result.text && (
            <div className="mt-3 pt-3 border-t border-zinc-800/50">
              <pre className="text-xs text-zinc-400 font-mono whitespace-pre-wrap">{result.text}</pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
