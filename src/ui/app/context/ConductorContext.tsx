import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";

export type Session = {
  issueId: string;
  issueIdentifier: string;
  issueTitle: string;
  status: string;
  sessionId?: string;
  workspacePath?: string;
  turnCount: number;
  totalCostUsd: number;
  attempt: number;
  lastOutputAt: number;
  startedAt: number;
  error?: string;
  retryAt?: number;
};

export type LogEntry = { timestamp: number; message: string };

export type ActivityEvent = {
  type: string;
  timestamp: number;
  issueIdentifier?: string;
  detail?: string;
};

type ConductorState = {
  connected: boolean;
  sessions: Session[];
  logs: LogEntry[];
  activities: ActivityEvent[];
  sessionOutputs: Map<string, string[]>;
  subscribe: (sessionId: string) => void;
  unsubscribe: (sessionId: string) => void;
};

const ConductorContext = createContext<ConductorState>({
  connected: false,
  sessions: [],
  logs: [],
  activities: [],
  sessionOutputs: new Map(),
  subscribe: () => {},
  unsubscribe: () => {},
});

export function useConductor() {
  return useContext(ConductorContext);
}

export function ConductorProvider({ children }: { children: React.ReactNode }) {
  const [connected, setConnected] = useState(false);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [activities, setActivities] = useState<ActivityEvent[]>([]);
  const [sessionOutputs, setSessionOutputs] = useState<Map<string, string[]>>(new Map());
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<Timer | null>(null);

  const connect = useCallback(() => {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(url);

    ws.onopen = () => setConnected(true);
    ws.onclose = () => {
      setConnected(false);
      reconnectTimer.current = setTimeout(connect, 2000);
    };
    ws.onerror = () => ws.close();

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        switch (msg.type) {
          case "sessions":
            setSessions(msg.data);
            break;
          case "session:update": {
            const updated = msg.data;
            setSessions((prev) => {
              const idx = prev.findIndex((s) => s.issueId === updated.issueId);
              if (idx >= 0) {
                const next = [...prev];
                next[idx] = updated;
                return next;
              }
              return [...prev, updated];
            });
            break;
          }
          case "session:remove":
            setSessions((prev) => prev.filter((s) => s.issueId !== msg.issueId));
            break;
          case "log":
            setLogs((prev) => [...prev.slice(-300), { timestamp: msg.timestamp, message: msg.message }]);
            break;
          case "session:output":
            setSessionOutputs((prev) => {
              const next = new Map(prev);
              const lines = next.get(msg.sessionId) ?? [];
              next.set(msg.sessionId, [...lines.slice(-500), msg.text]);
              return next;
            });
            break;
          case "activity":
            setActivities((prev) => [...prev.slice(-100), msg.event]);
            break;
        }
      } catch {}
    };

    wsRef.current = ws;
  }, []);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
    };
  }, [connect]);

  const subscribe = useCallback((sessionId: string) => {
    wsRef.current?.send(JSON.stringify({ type: "subscribe", sessionId }));
  }, []);

  const unsubscribe = useCallback((sessionId: string) => {
    wsRef.current?.send(JSON.stringify({ type: "unsubscribe", sessionId }));
  }, []);

  return (
    <ConductorContext.Provider value={{ connected, sessions, logs, activities, sessionOutputs, subscribe, unsubscribe }}>
      {children}
    </ConductorContext.Provider>
  );
}
