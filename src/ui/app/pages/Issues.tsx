import React, { useState, useMemo } from "react";
import { useConductor } from "../context/ConductorContext";
import { StatusBadge } from "../components/StatusBadge";
import { useFetch } from "../hooks/useFetch";

type Issue = {
  id: string;
  identifier: string;
  title: string;
  description?: string;
  state: string;
  priority?: number;
  labels?: string[];
};

type FilterTab = "all" | "active" | "terminal";

const PRIORITY_LABELS: Record<number, string> = {
  0: "None",
  1: "Urgent",
  2: "High",
  3: "Medium",
  4: "Low",
};

function isTerminalState(state: string): boolean {
  return state === "done" || state === "completed" || state === "cancelled" || state === "closed";
}

export function Issues() {
  const { sessions } = useConductor();
  const { data: issues, loading, error, refetch } = useFetch<Issue[]>("/api/issues");
  const [filter, setFilter] = useState<FilterTab>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [dispatching, setDispatching] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (!issues) return [];
    switch (filter) {
      case "active":
        return issues.filter((i) => !isTerminalState(i.state));
      case "terminal":
        return issues.filter((i) => isTerminalState(i.state));
      default:
        return issues;
    }
  }, [issues, filter]);

  const filters: { key: FilterTab; label: string }[] = [
    { key: "all", label: "All" },
    { key: "active", label: "Active" },
    { key: "terminal", label: "Terminal" },
  ];

  const getAgentStatus = (issue: Issue) => {
    const session = sessions.find(
      (s) =>
        s.issueId === issue.id &&
        (s.status === "running" || s.status === "starting" || s.status === "waiting"),
    );
    return session ?? null;
  };

  const handleDispatch = async (issueId: string) => {
    setDispatching(issueId);
    try {
      await fetch(`/api/issues/${issueId}/dispatch`, { method: "POST" });
      refetch();
    } catch {}
    setDispatching(null);
  };

  // No tracker configured
  if (error) {
    return (
      <div className="p-6 max-w-7xl mx-auto">
        <h1 className="text-lg font-semibold text-zinc-100 mb-6">Issues</h1>
        <div className="glass rounded-xl py-16 text-center space-y-3">
          <div className="text-zinc-400 text-sm">No issue tracker configured</div>
          <p className="text-zinc-600 text-xs max-w-md mx-auto">
            Set up a <span className="font-mono text-zinc-500">WORKFLOW.md</span> file in your project root to
            connect an issue tracker. Conductor will automatically discover issues and dispatch agents.
          </p>
          <a
            href="#/workflow"
            className="inline-block mt-2 px-4 py-1.5 rounded-md text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors"
          >
            Configure Workflow
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-zinc-100">Issues</h1>
        <button
          onClick={refetch}
          className="px-3 py-1.5 rounded-md text-xs text-zinc-500 hover:text-zinc-300 border border-zinc-800 hover:border-zinc-700 transition-colors"
        >
          Refresh
        </button>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-1 bg-zinc-900/50 rounded-lg p-1 w-fit">
        {filters.map((f) => {
          const count =
            f.key === "all"
              ? issues?.length ?? 0
              : f.key === "active"
                ? (issues ?? []).filter((i) => !isTerminalState(i.state)).length
                : (issues ?? []).filter((i) => isTerminalState(i.state)).length;
          const active = filter === f.key;
          return (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 ${
                active
                  ? "bg-emerald-500/15 text-emerald-400"
                  : "text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800/50"
              }`}
            >
              {f.label}
              <span
                className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-full ${
                  active ? "bg-emerald-500/20 text-emerald-400" : "bg-zinc-800 text-zinc-500"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Loading */}
      {loading && (
        <div className="glass rounded-xl py-12 text-center">
          <span className="text-zinc-500 text-sm">Loading issues...</span>
        </div>
      )}

      {/* Table */}
      {!loading && filtered.length === 0 && (
        <div className="glass rounded-xl py-12 text-center">
          <span className="text-zinc-500 text-sm">No issues found.</span>
        </div>
      )}

      {!loading && filtered.length > 0 && (
        <div className="glass rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-zinc-500 border-b border-zinc-800/30">
                  <th className="px-5 py-2.5 font-medium">Identifier</th>
                  <th className="px-3 py-2.5 font-medium">Title</th>
                  <th className="px-3 py-2.5 font-medium">State</th>
                  <th className="px-3 py-2.5 font-medium">Priority</th>
                  <th className="px-3 py-2.5 font-medium">Labels</th>
                  <th className="px-3 py-2.5 font-medium">Agent Status</th>
                  <th className="px-5 py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((issue) => {
                  const agentSession = getAgentStatus(issue);
                  const expanded = expandedId === issue.id;
                  return (
                    <React.Fragment key={issue.id}>
                      <tr
                        onClick={() => setExpandedId(expanded ? null : issue.id)}
                        className="border-b border-zinc-800/20 cursor-pointer hover:bg-zinc-800/30 transition-colors"
                      >
                        <td className="px-5 py-3 font-mono text-xs text-zinc-200">{issue.identifier}</td>
                        <td className="px-3 py-3 text-xs text-zinc-300 max-w-[250px] truncate">{issue.title}</td>
                        <td className="px-3 py-3">
                          <StatusBadge status={issue.state} />
                        </td>
                        <td className="px-3 py-3 text-xs text-zinc-400">
                          {issue.priority != null ? PRIORITY_LABELS[issue.priority] ?? `P${issue.priority}` : "-"}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex gap-1 flex-wrap">
                            {(issue.labels ?? []).map((label) => (
                              <span
                                key={label}
                                className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-zinc-800 text-zinc-400 border border-zinc-700/50"
                              >
                                {label}
                              </span>
                            ))}
                            {(!issue.labels || issue.labels.length === 0) && (
                              <span className="text-xs text-zinc-600">-</span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-xs">
                          {agentSession ? (
                            <a
                              href={`#/sessions/${agentSession.issueId}`}
                              onClick={(e) => e.stopPropagation()}
                              className="text-emerald-400 hover:text-emerald-300 transition-colors"
                            >
                              Running
                            </a>
                          ) : (
                            <span className="text-zinc-600">Idle</span>
                          )}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDispatch(issue.id);
                            }}
                            disabled={dispatching === issue.id || !!agentSession}
                            className="px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            {dispatching === issue.id ? "Dispatching..." : "Dispatch Agent"}
                          </button>
                        </td>
                      </tr>
                      {expanded && issue.description && (
                        <tr className="border-b border-zinc-800/20">
                          <td colSpan={7} className="px-5 py-4 bg-zinc-900/30">
                            <pre className="text-xs text-zinc-400 whitespace-pre-wrap font-sans leading-relaxed max-h-48 overflow-y-auto">
                              {issue.description}
                            </pre>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
