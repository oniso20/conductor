import React, { useState, useCallback } from "react";
import { useFetch } from "../hooks/useFetch";
import { StatusBadge } from "../components/StatusBadge";

type Memory = {
  id: number;
  content: string;
  category: string;
  sourcePipeline: string;
  sourceStage: string;
  tags: string[];
  createdAt: string;
  accessCount: number;
};

type MemoryStats = {
  total: number;
  active: number;
  superseded: number;
  byCategory: Record<string, number>;
  byPipeline: Record<string, number>;
};

const CATEGORIES = ["all", "decision", "pattern", "gotcha", "fact", "error"];

function relativeTime(dateStr: string): string {
  const ms = Date.now() - new Date(dateStr).getTime();
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

export function MemoryBrowser() {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("all");
  const [searchTrigger, setSearchTrigger] = useState(0);

  const categoryParam = activeCategory !== "all" ? `&category=${activeCategory}` : "";
  const url = searchQuery
    ? `/api/memory/search?q=${encodeURIComponent(searchQuery)}${categoryParam}`
    : `/api/memory?limit=50${categoryParam}`;

  const { data: memories, loading, refetch } = useFetch<Memory[]>(url, [
    searchTrigger,
    activeCategory,
  ]);
  const { data: stats } = useFetch<MemoryStats>("/api/memory/stats");

  const handleSearch = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      setSearchTrigger((n) => n + 1);
    },
    []
  );

  const handleDelete = useCallback(
    async (id: number) => {
      await fetch(`/api/memory/${id}`, { method: "DELETE" });
      refetch();
    },
    [refetch]
  );

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Memory Browser</h2>
        {stats && (
          <div className="text-xs text-zinc-400 dark:text-zinc-500">
            {stats.active} active / {stats.total} total
          </div>
        )}
      </div>

      {/* Stats cards */}
      {stats && (
        <div className="grid grid-cols-5 gap-3">
          {Object.entries(stats.byCategory).map(([cat, count]) => (
            <div
              key={cat}
              className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2 cursor-pointer hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors"
              onClick={() => setActiveCategory(cat === activeCategory ? "all" : cat)}
            >
              <div className="flex items-center justify-between">
                <StatusBadge status={cat} />
                <span className="text-lg font-mono font-semibold text-zinc-800 dark:text-zinc-200">
                  {count}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Search + filter */}
      <div className="flex gap-3">
        <form onSubmit={handleSearch} className="flex-1">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search memories..."
            className="w-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-lg px-4 py-2 text-sm text-zinc-800 dark:text-zinc-200 placeholder-zinc-400 dark:placeholder-zinc-600 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600 transition-colors"
          />
        </form>
        <div className="flex gap-1">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                activeCategory === cat
                  ? "bg-zinc-200 dark:bg-zinc-700 text-zinc-900 dark:text-zinc-100"
                  : "text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-200"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Results */}
      {loading && <p className="text-zinc-400 dark:text-zinc-500 text-center py-8">Loading...</p>}

      {memories && memories.length === 0 && (
        <div className="text-center py-12 text-zinc-400 dark:text-zinc-500">
          <p className="text-lg mb-2">No memories found</p>
          <p className="text-sm">
            {searchQuery ? "Try a different search" : "Memories are created during pipeline runs"}
          </p>
        </div>
      )}

      {memories && memories.length > 0 && (
        <div className="space-y-2">
          {memories.map((memory) => (
            <div
              key={memory.id}
              className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg px-4 py-3 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors group"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <StatusBadge status={memory.category} />
                    <span className="text-xs text-zinc-400 dark:text-zinc-500">
                      {memory.sourcePipeline}/{memory.sourceStage}
                    </span>
                    <span className="text-xs text-zinc-400 dark:text-zinc-600">
                      {relativeTime(memory.createdAt)}
                    </span>
                  </div>
                  <p className="text-sm text-zinc-800 dark:text-zinc-200">{memory.content}</p>
                  {memory.tags.length > 0 && (
                    <div className="flex gap-1 mt-2">
                      {memory.tags.map((tag) => (
                        <span
                          key={tag}
                          className="px-1.5 py-0.5 bg-zinc-200 dark:bg-zinc-800 rounded text-xs text-zinc-500 dark:text-zinc-400"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  onClick={() => handleDelete(memory.id)}
                  className="text-zinc-400 dark:text-zinc-600 hover:text-red-600 dark:hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all text-xs px-2 py-1"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
