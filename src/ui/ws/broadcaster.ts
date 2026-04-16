import type { ServerWebSocket } from "bun";
import type { WsServerMessage, ActivityEvent } from "./protocol.js";
import type { AgentSession } from "../../serve/types.js";

export class Broadcaster {
  private clients = new Set<ServerWebSocket<unknown>>();
  private subscriptions = new Map<string, Set<ServerWebSocket<unknown>>>();

  addClient(ws: ServerWebSocket<unknown>): void {
    this.clients.add(ws);
  }

  removeClient(ws: ServerWebSocket<unknown>): void {
    this.clients.delete(ws);
    // Clean up subscriptions
    for (const [, subs] of this.subscriptions) {
      subs.delete(ws);
    }
  }

  subscribeToSession(ws: ServerWebSocket<unknown>, sessionId: string): void {
    if (!this.subscriptions.has(sessionId)) {
      this.subscriptions.set(sessionId, new Set());
    }
    this.subscriptions.get(sessionId)!.add(ws);
  }

  unsubscribeFromSession(ws: ServerWebSocket<unknown>, sessionId: string): void {
    this.subscriptions.get(sessionId)?.delete(ws);
  }

  get clientCount(): number {
    return this.clients.size;
  }

  broadcast(msg: WsServerMessage): void {
    const data = JSON.stringify(msg);
    for (const ws of this.clients) {
      try {
        ws.send(data);
      } catch {
        this.clients.delete(ws);
      }
    }
  }

  broadcastSessions(sessions: Map<string, AgentSession>): void {
    this.broadcast({
      type: "sessions",
      data: [...sessions.values()],
    });
  }

  broadcastSessionUpdate(session: AgentSession): void {
    this.broadcast({
      type: "session:update",
      data: session,
    });
  }

  broadcastSessionOutput(sessionId: string, text: string): void {
    const subs = this.subscriptions.get(sessionId);
    if (!subs || subs.size === 0) return;
    const data = JSON.stringify({
      type: "session:output",
      sessionId,
      text,
      timestamp: Date.now(),
    });
    for (const ws of subs) {
      try {
        ws.send(data);
      } catch {
        subs.delete(ws);
      }
    }
  }

  broadcastLog(message: string): void {
    this.broadcast({
      type: "log",
      timestamp: Date.now(),
      message,
    });
  }

  broadcastActivity(event: ActivityEvent): void {
    this.broadcast({
      type: "activity",
      event,
    });
  }

  broadcastConfigReload(): void {
    this.broadcast({ type: "config:reload" });
  }
}
