import type { AgentSession } from "../../serve/types.js";

export type ActivityEvent = {
  type: "agent_started" | "agent_completed" | "agent_failed" | "issue_dispatched" | "config_reloaded";
  timestamp: number;
  sessionId?: string;
  issueIdentifier?: string;
  detail?: string;
};

// Server -> Client messages
export type WsServerMessage =
  | { type: "sessions"; data: AgentSession[] }
  | { type: "session:update"; data: AgentSession }
  | { type: "session:remove"; issueId: string }
  | { type: "session:output"; sessionId: string; text: string; timestamp: number }
  | { type: "log"; timestamp: number; message: string }
  | { type: "activity"; event: ActivityEvent }
  | { type: "config:reload" };

// Client -> Server messages
export type WsClientMessage =
  | { type: "subscribe"; sessionId: string }
  | { type: "unsubscribe"; sessionId: string };
