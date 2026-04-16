import type { ApiContext } from "./routes.js";
import { json } from "./routes.js";
import type { MemoryCategory } from "../../memory/types.js";

export function handleMemoryRequest(
  url: URL,
  req: Request,
  context: ApiContext
): Response {
  if (!context.memoryStore) {
    return json({ error: "Memory store not available" }, 503);
  }

  const store = context.memoryStore;
  const path = url.pathname;

  // GET /api/memory/stats
  if (path === "/api/memory/stats" && req.method === "GET") {
    return json(store.stats());
  }

  // GET /api/memory/search?q=...
  if (path === "/api/memory/search" && req.method === "GET") {
    const query = url.searchParams.get("q") ?? "";
    const limit = parseInt(url.searchParams.get("limit") ?? "20", 10);
    if (!query) return json([]);
    return json(store.search(query, limit));
  }

  // DELETE /api/memory/:id
  const deleteMatch = path.match(/^\/api\/memory\/(\d+)$/);
  if (deleteMatch && req.method === "DELETE") {
    const id = parseInt(deleteMatch[1], 10);
    const deleted = store.delete(id);
    return json({ deleted }, deleted ? 200 : 404);
  }

  // GET /api/memory
  if (path === "/api/memory" && req.method === "GET") {
    const category = url.searchParams.get("category") as MemoryCategory | null;
    const limit = parseInt(url.searchParams.get("limit") ?? "50", 10);
    const memories = store.list({
      category: category ?? undefined,
      limit,
    });
    return json(memories);
  }

  return json({ error: "Not found" }, 404);
}
