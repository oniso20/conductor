import { join, resolve, extname } from "node:path";
import { existsSync } from "node:fs";
import type { ServerWebSocket } from "bun";
import { handleApi, type ApiContext } from "./api/routes.js";
import { Broadcaster } from "./ws/broadcaster.js";
import { buildUI } from "./build.js";

export type UIServerOptions = {
  port: number;
  cwd: string;
  context: ApiContext;
  broadcaster: Broadcaster;
  dev?: boolean;
};

const ROOT = resolve(import.meta.dir, "../..");
const DIST_DIR = join(ROOT, "dist/ui");

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".map": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

export async function startUIServer(options: UIServerOptions): Promise<void> {
  const { port, context, broadcaster } = options;

  // Build the React app if dist doesn't exist
  if (!existsSync(join(DIST_DIR, "index.html"))) {
    console.log("Building UI...");
    await buildUI();
  }

  const server = Bun.serve({
    port,
    idleTimeout: 255, // Max allowed — agent responses can take minutes
    fetch(req, server) {
      const url = new URL(req.url);

      // CORS preflight
      if (req.method === "OPTIONS") {
        return new Response(null, {
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type",
          },
        });
      }

      // WebSocket upgrade
      if (url.pathname === "/ws") {
        const upgraded = server.upgrade(req);
        if (!upgraded) {
          return new Response("WebSocket upgrade failed", { status: 400 });
        }
        return undefined as unknown as Response;
      }

      // API routes
      if (url.pathname.startsWith("/api/")) {
        return handleApi(url, req, context);
      }

      // Static files
      return serveStatic(url.pathname);
    },

    websocket: {
      open(ws: ServerWebSocket<unknown>) {
        broadcaster.addClient(ws);
        // Send initial snapshot
        broadcaster.broadcastSessions(context.sessions);
      },
      close(ws: ServerWebSocket<unknown>) {
        broadcaster.removeClient(ws);
      },
      message(ws: ServerWebSocket<unknown>, message: string | Buffer) {
        try {
          const msg = JSON.parse(typeof message === "string" ? message : message.toString());
          if (msg.type === "subscribe" && msg.sessionId) {
            broadcaster.subscribeToSession(ws, msg.sessionId);
          } else if (msg.type === "unsubscribe" && msg.sessionId) {
            broadcaster.unsubscribeFromSession(ws, msg.sessionId);
          }
        } catch {}
      },
    },
  });

  console.log(`\n  Conductor UI running at http://localhost:${server.port}\n`);
}

function serveStatic(pathname: string): Response {
  // Try exact file
  const ext = extname(pathname);
  if (ext) {
    const filePath = join(DIST_DIR, pathname);
    const file = Bun.file(filePath);
    if (file.size > 0) {
      return new Response(file, {
        headers: {
          "Content-Type": CONTENT_TYPES[ext] ?? "application/octet-stream",
          "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=31536000",
        },
      });
    }
  }

  // SPA fallback: serve index.html
  const indexFile = Bun.file(join(DIST_DIR, "index.html"));
  return new Response(indexFile, {
    headers: { "Content-Type": "text/html", "Cache-Control": "no-cache" },
  });
}
