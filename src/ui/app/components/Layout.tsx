import React from "react";

const NAV_ITEMS = [
  { path: "#/", label: "Dashboard" },
  { path: "#/sessions", label: "Sessions" },
  { path: "#/new", label: "New Run" },
  { path: "#/issues", label: "Issues" },
  { path: "#/analytics", label: "Analytics" },
  { path: "#/runs", label: "Runs" },
  { path: "#/memory", label: "Memory" },
  { path: "#/workflow", label: "Workflow" },
];

export function Layout({
  currentPath,
  children,
}: {
  currentPath: string;
  children: React.ReactNode;
}) {
  const isActive = (path: string) => {
    if (path === "#/") return currentPath === "#/" || currentPath === "#/dashboard";
    if (path === "#/sessions") return currentPath === "#/sessions" || currentPath.startsWith("#/sessions/");
    if (path === "#/runs") return currentPath === "#/runs" || currentPath.startsWith("#/runs/");
    return currentPath === path;
  };

  return (
    <div className="h-full flex flex-col bg-zinc-950 text-zinc-100">
      {/* Top bar */}
      <header className="glass flex items-center justify-between px-6 py-2.5 border-b border-zinc-800/50">
        <div className="flex items-center gap-3">
          <h1 className="text-base font-semibold tracking-tight text-zinc-100">
            conductor
          </h1>
          <span className="text-xs text-zinc-600 font-mono">v0.1.0</span>
        </div>
        <nav className="flex items-center gap-0.5">
          {NAV_ITEMS.map((item) => (
            <a
              key={item.path}
              href={item.path}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                isActive(item.path)
                  ? "bg-zinc-800 text-zinc-100"
                  : "text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800/40"
              }`}
            >
              {item.label}
            </a>
          ))}
        </nav>
      </header>

      {/* Content */}
      <main className="flex-1 overflow-auto scrollbar-thin">
        {children}
      </main>
    </div>
  );
}
