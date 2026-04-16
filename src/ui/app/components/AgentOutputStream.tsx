import React, { useEffect, useRef, useState } from "react";

export function AgentOutputStream({ lines }: { lines: string[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const shouldAutoScroll = useRef(true);
  const [showCursor, setShowCursor] = useState(true);
  const prevLengthRef = useRef(lines.length);

  // Track whether lines are actively being added
  useEffect(() => {
    if (lines.length > prevLengthRef.current) {
      setShowCursor(true);
    }
    prevLengthRef.current = lines.length;

    const timeout = setTimeout(() => setShowCursor(false), 3000);
    return () => clearTimeout(timeout);
  }, [lines.length]);

  // Auto-scroll management
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handleScroll = () => {
      shouldAutoScroll.current = el.scrollTop + el.clientHeight >= el.scrollHeight - 30;
    };
    el.addEventListener("scroll", handleScroll);
    return () => el.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    if (shouldAutoScroll.current && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [lines]);

  return (
    <div className="glass rounded-xl flex flex-col h-full overflow-hidden">
      <div className="px-4 py-2.5 border-b border-zinc-800/50 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <div className="flex gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
            <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
            <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
          </div>
          <span className="text-xs text-zinc-500 font-mono ml-2">agent output</span>
        </div>
        <span className="text-xs text-zinc-600 tabular-nums font-mono">{lines.length} lines</span>
      </div>

      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto scrollbar-thin p-4 min-h-0"
        style={{ backgroundColor: "rgba(9, 9, 11, 0.8)" }}
      >
        {lines.length === 0 ? (
          <div className="text-zinc-600 text-xs font-mono">
            Waiting for output...
          </div>
        ) : (
          <pre className="text-xs font-mono leading-relaxed whitespace-pre-wrap break-words">
            {lines.map((line, i) => (
              <div key={i} className="text-zinc-300 hover:text-zinc-100 transition-colors">
                {line}
              </div>
            ))}
            {showCursor && (
              <span className="inline-block w-2 h-4 bg-emerald-400 animate-pulse ml-0.5 align-middle" />
            )}
          </pre>
        )}
      </div>
    </div>
  );
}
