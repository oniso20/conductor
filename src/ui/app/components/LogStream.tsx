import React, { useRef, useEffect } from "react";

type LogEntry = {
  timestamp: number;
  message: string;
};

export function LogStream({ logs }: { logs: LogEntry[] }) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs.length]);

  return (
    <div className="bg-zinc-50 dark:bg-zinc-925 rounded-lg border border-zinc-200 dark:border-zinc-800 overflow-hidden">
      <div className="px-3 py-2 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
        <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Logs</span>
        <span className="text-xs text-zinc-400 dark:text-zinc-600">{logs.length} entries</span>
      </div>
      <div className="max-h-64 overflow-y-auto scrollbar-thin p-2 font-mono text-xs">
        {logs.length === 0 ? (
          <p className="text-zinc-400 dark:text-zinc-600 py-2 text-center">No logs yet</p>
        ) : (
          logs.map((log, i) => (
            <div key={i} className="flex gap-2 py-0.5 hover:bg-zinc-100 dark:hover:bg-zinc-800/50 px-1 rounded">
              <span className="text-zinc-400 dark:text-zinc-600 shrink-0">
                {new Date(log.timestamp).toLocaleTimeString()}
              </span>
              <span className="text-zinc-700 dark:text-zinc-300">{log.message}</span>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
