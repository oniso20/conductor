import React, { useState, useCallback, useRef, useEffect } from "react";

type OutputEntry =
  | { type: "pipeline"; name: string; stages: string[]; message: string }
  | { type: "stage"; name: string; status: string; result?: string; costUsd?: number; turns?: number; durationMs?: number }
  | { type: "result"; success: boolean; error?: string; totalCostUsd?: number; totalDurationMs?: number; stageCount?: number; durationMs?: number };

type Settings = {
  model: string;
  permissionMode: string;
  tools: string[];
  maxTurns: number;
  maxBudgetUsd: number;
};

type HistoryEntry = {
  prompt: string;
  timestamp: number;
  success?: boolean;
  costUsd?: number;
  durationMs?: number;
};

const MODELS = ["claude-sonnet-4-6", "claude-opus-4-6", "claude-haiku-4-5-20251001"];
const PERMISSION_MODES = ["default", "acceptEdits", "bypassPermissions", "plan", "dontAsk"];
const ALL_TOOLS = ["Read", "Edit", "Write", "Bash", "Glob", "Grep", "Agent", "Skill"];

const DEFAULT_SETTINGS: Settings = {
  model: "claude-sonnet-4-6",
  permissionMode: "acceptEdits",
  tools: ["Read", "Edit", "Write", "Bash", "Glob", "Grep"],
  maxTurns: 15,
  maxBudgetUsd: 2.0,
};

function loadHistory(): HistoryEntry[] {
  try {
    return JSON.parse(localStorage.getItem("conductor:prompt-history") ?? "[]");
  } catch {
    return [];
  }
}

function saveHistory(history: HistoryEntry[]) {
  localStorage.setItem("conductor:prompt-history", JSON.stringify(history.slice(-50)));
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${s % 60}s`;
}

export function Prompt() {
  const [prompt, setPrompt] = useState("");
  const [output, setOutput] = useState<OutputEntry[]>([]);
  const [running, setRunning] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [showSettings, setShowSettings] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>(loadHistory);
  const [showHistory, setShowHistory] = useState(false);
  const outputRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [output]);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  const handleSubmit = useCallback(async () => {
    const trimmed = prompt.trim();
    if (!trimmed || running) return;

    setRunning(true);
    setOutput([]);

    const entry: HistoryEntry = { prompt: trimmed, timestamp: Date.now() };

    try {
      const res = await fetch("/api/prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: trimmed,
          model: settings.model,
          permissionMode: settings.permissionMode,
          tools: settings.tools,
          maxTurns: settings.maxTurns,
          maxBudgetUsd: settings.maxBudgetUsd,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        setOutput([{ type: "result", success: false, error: data.error ?? `HTTP ${res.status}` }]);
        setRunning(false);
        return;
      }

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      if (!reader) {
        setOutput([{ type: "result", success: false, error: "No response body" }]);
        setRunning(false);
        return;
      }

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value);
        for (const line of text.split("\n")) {
          if (!line.startsWith("data: ")) continue;
          try {
            const event = JSON.parse(line.slice(6));
            setOutput((prev) => [...prev, event]);
            if (event.type === "result") {
              entry.success = event.success;
              entry.costUsd = event.totalCostUsd;
              entry.durationMs = event.durationMs;
            }
          } catch {}
        }
      }
    } catch (err) {
      setOutput((prev) => [
        ...prev,
        { type: "result", success: false, error: err instanceof Error ? err.message : String(err) },
      ]);
    } finally {
      setRunning(false);
      const newHistory = [...history, entry];
      setHistory(newHistory);
      saveHistory(newHistory);
    }
  }, [prompt, running, settings, history]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        handleSubmit();
      }
    },
    [handleSubmit]
  );

  const clearHistory = useCallback(() => {
    setHistory([]);
    localStorage.removeItem("conductor:prompt-history");
  }, []);

  const loadFromHistory = useCallback((entry: HistoryEntry) => {
    setPrompt(entry.prompt);
    setShowHistory(false);
    textareaRef.current?.focus();
  }, []);

  const pipelineInfo = output.find(
    (e): e is OutputEntry & { type: "pipeline" } => e.type === "pipeline"
  );

  const stageResults = output.filter(
    (e): e is OutputEntry & { type: "stage" } => e.type === "stage"
  );

  const result = output.find(
    (e): e is OutputEntry & { type: "result" } => e.type === "result"
  );

  const completedStageNames = new Set(stageResults.map((s) => s.name));
  const hasOutput = output.length > 0;

  return (
    <div className="h-full flex flex-col">
      <div className="flex-1 flex overflow-hidden">
        {showHistory && (
          <div className="w-72 border-r border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-925 flex flex-col shrink-0">
            <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">History</span>
              <button onClick={clearHistory} className="text-xs text-zinc-400 dark:text-zinc-600 hover:text-red-600 dark:hover:text-red-400 transition-colors">Clear</button>
            </div>
            <div className="flex-1 overflow-y-auto scrollbar-thin">
              {history.length === 0 ? (
                <p className="text-xs text-zinc-400 dark:text-zinc-600 text-center py-8">No history yet</p>
              ) : (
                [...history].reverse().map((entry, i) => (
                  <button key={i} onClick={() => loadFromHistory(entry)} className="w-full text-left px-4 py-3 border-b border-zinc-200 dark:border-zinc-800/50 hover:bg-zinc-100 dark:hover:bg-zinc-800/50 transition-colors">
                    <p className="text-xs text-zinc-700 dark:text-zinc-300 line-clamp-2">{entry.prompt}</p>
                    <div className="flex items-center gap-2 mt-1.5">
                      <span className="text-xs text-zinc-400 dark:text-zinc-600">{new Date(entry.timestamp).toLocaleTimeString()}</span>
                      {entry.success !== undefined && <span className={`w-1.5 h-1.5 rounded-full ${entry.success ? "bg-emerald-500" : "bg-red-500"}`} />}
                      {entry.costUsd !== undefined && <span className="text-xs text-zinc-400 dark:text-zinc-600">${entry.costUsd.toFixed(2)}</span>}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        )}

        <div className="flex-1 flex flex-col min-w-0">
          {hasOutput ? (
            <div ref={outputRef} className="flex-1 overflow-y-auto scrollbar-thin p-6">
              <div className="max-w-3xl mx-auto space-y-4">
                <div className="flex gap-3">
                  <div className="w-7 h-7 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0">
                    <span className="text-xs text-blue-400">U</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap">{prompt}</p>
                  </div>
                </div>

                <div className="flex gap-3">
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
                    <span className="text-xs text-emerald-400">P</span>
                  </div>
                  <div className="flex-1 min-w-0 space-y-3">
                    {pipelineInfo && <div className="text-xs text-zinc-500 dark:text-zinc-400">{pipelineInfo.message}</div>}

                    {pipelineInfo && (
                      <div className="space-y-2">
                        {pipelineInfo.stages.map((stageName) => {
                          const stageResult = stageResults.find((s) => s.name === stageName);
                          const isCompleted = completedStageNames.has(stageName);
                          const stageIndex = pipelineInfo.stages.indexOf(stageName);
                          const prevStagesComplete = pipelineInfo.stages.slice(0, stageIndex).every((s) => completedStageNames.has(s));
                          const isActive = running && !isCompleted && prevStagesComplete && !result;

                          return (
                            <div key={stageName} className={`rounded-lg border px-4 py-3 transition-all ${isCompleted ? "border-emerald-500/20 bg-emerald-500/5" : isActive ? "border-blue-500/30 bg-blue-500/5" : "border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50"}`}>
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  {isCompleted && <span className="text-emerald-400 text-sm">&#10003;</span>}
                                  {isActive && <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse" />}
                                  {!isCompleted && !isActive && <span className="w-2 h-2 rounded-full bg-zinc-300 dark:bg-zinc-600" />}
                                  <span className={`text-sm font-medium font-mono ${isCompleted ? "text-emerald-400" : isActive ? "text-blue-400" : "text-zinc-400 dark:text-zinc-500"}`}>{stageName}</span>
                                </div>
                                {stageResult && (
                                  <div className="flex items-center gap-3 text-xs text-zinc-500 font-mono">
                                    {stageResult.turns !== undefined && <span>{stageResult.turns} turns</span>}
                                    {stageResult.costUsd !== undefined && <span>${stageResult.costUsd.toFixed(2)}</span>}
                                    {stageResult.durationMs !== undefined && <span>{formatDuration(stageResult.durationMs)}</span>}
                                  </div>
                                )}
                              </div>
                              {stageResult?.result && (
                                <details className="mt-2">
                                  <summary className="text-xs text-zinc-500 cursor-pointer hover:text-zinc-700 dark:hover:text-zinc-300 transition-colors">Show output</summary>
                                  <pre className="mt-2 text-xs text-zinc-600 dark:text-zinc-300 whitespace-pre-wrap font-mono max-h-48 overflow-y-auto scrollbar-thin bg-zinc-100 dark:bg-zinc-900 rounded p-2">{stageResult.result}</pre>
                                </details>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {running && !pipelineInfo && !result && (
                      <div className="flex items-center gap-2 text-xs text-zinc-500">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                        Creating pipeline...
                      </div>
                    )}

                    {result && (
                      <div className={`rounded-lg border px-4 py-3 text-xs ${result.success ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-400" : "border-red-500/20 bg-red-500/5 text-red-400"}`}>
                        <div className="flex items-center gap-4">
                          <span className="font-medium text-sm">{result.success ? "Pipeline completed" : "Pipeline failed"}</span>
                          {result.error && <span className="text-red-300">{result.error}</span>}
                        </div>
                        {(result.totalCostUsd !== undefined || result.totalDurationMs !== undefined) && (
                          <div className="flex items-center gap-4 mt-1.5 text-zinc-500">
                            {result.stageCount !== undefined && <span>{result.stageCount} stages</span>}
                            {result.totalCostUsd !== undefined && <span>${result.totalCostUsd.toFixed(2)} total</span>}
                            {result.totalDurationMs !== undefined && <span>{formatDuration(result.totalDurationMs)}</span>}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center max-w-lg">
                <h2 className="text-2xl font-semibold text-zinc-800 dark:text-zinc-100 mb-2">What would you like to build?</h2>
                <p className="text-sm text-zinc-500 mb-6">Describe a task and Conductor will create a pipeline to plan, implement, and review it.</p>
                <div className="flex flex-wrap justify-center gap-2">
                  {["Add a REST API endpoint for user profiles", "Refactor the auth module to use JWT", "Write tests for the payment service"].map((suggestion) => (
                    <button key={suggestion} onClick={() => { setPrompt(suggestion); textareaRef.current?.focus(); }} className="px-3 py-1.5 rounded-lg text-xs text-zinc-500 dark:text-zinc-400 bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors">
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-925 px-6 py-4">
            <div className="max-w-3xl mx-auto">
              {showSettings && (
                <div className="mb-3 p-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg space-y-3">
                  <div className="grid grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs text-zinc-500 mb-1">Model</label>
                      <select value={settings.model} onChange={(e) => setSettings({ ...settings, model: e.target.value })} className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded px-2 py-1.5 text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none">
                        {MODELS.map((m) => <option key={m} value={m}>{m.replace("claude-", "")}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-500 mb-1">Permission</label>
                      <select value={settings.permissionMode} onChange={(e) => setSettings({ ...settings, permissionMode: e.target.value })} className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded px-2 py-1.5 text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none">
                        {PERMISSION_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-500 mb-1">Max Turns</label>
                      <input type="number" value={settings.maxTurns} onChange={(e) => setSettings({ ...settings, maxTurns: Number(e.target.value) })} className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded px-2 py-1.5 text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none" />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-500 mb-1">Budget ($)</label>
                      <input type="number" step="0.50" value={settings.maxBudgetUsd} onChange={(e) => setSettings({ ...settings, maxBudgetUsd: Number(e.target.value) })} className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded px-2 py-1.5 text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-500 mb-1">Tools</label>
                    <div className="flex flex-wrap gap-1.5">
                      {ALL_TOOLS.map((tool) => (
                        <button key={tool} onClick={() => setSettings({ ...settings, tools: settings.tools.includes(tool) ? settings.tools.filter((t) => t !== tool) : [...settings.tools, tool] })} className={`px-2 py-0.5 rounded text-xs font-medium border transition-colors ${settings.tools.includes(tool) ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30" : "bg-zinc-50 dark:bg-zinc-800 text-zinc-400 dark:text-zinc-500 border-zinc-200 dark:border-zinc-700 hover:text-zinc-600 dark:hover:text-zinc-300"}`}>
                          {tool}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div className="relative">
                <textarea ref={textareaRef} value={prompt} onChange={(e) => setPrompt(e.target.value)} onKeyDown={handleKeyDown} placeholder="Describe what you want to build..." disabled={running} rows={3} className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-3 pr-28 text-sm text-zinc-800 dark:text-zinc-200 placeholder-zinc-400 dark:placeholder-zinc-600 resize-none focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600 transition-colors disabled:opacity-50" />
                <div className="absolute right-2 bottom-2 flex items-center gap-1.5">
                  <button onClick={() => setShowHistory(!showHistory)} className={`p-1.5 rounded-lg text-xs transition-colors ${showHistory ? "bg-zinc-200 dark:bg-zinc-700 text-zinc-800 dark:text-zinc-200" : "text-zinc-400 dark:text-zinc-500 hover:text-zinc-600 dark:hover:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"}`} title="History">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                  </button>
                  <button onClick={() => setShowSettings(!showSettings)} className={`p-1.5 rounded-lg text-xs transition-colors ${showSettings ? "bg-zinc-200 dark:bg-zinc-700 text-zinc-800 dark:text-zinc-200" : "text-zinc-400 dark:text-zinc-500 hover:text-zinc-600 dark:hover:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"}`} title="Settings">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
                  </button>
                  <button onClick={handleSubmit} disabled={running || !prompt.trim()} className="px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                    {running ? "Running..." : "Send"}
                  </button>
                </div>
              </div>
              <p className="text-xs text-zinc-400 dark:text-zinc-600 mt-1.5 text-center">
                Pipeline: plan &rarr; implement &rarr; review
                <span className="mx-1.5">&middot;</span>
                {settings.model.replace("claude-", "")}
                <span className="mx-1.5">&middot;</span>
                ${settings.maxBudgetUsd.toFixed(2)} budget
                <span className="mx-1.5">&middot;</span>
                <span className="text-zinc-500 dark:text-zinc-700">Cmd+Enter to send</span>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
