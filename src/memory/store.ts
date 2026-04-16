import { Database } from "bun:sqlite";
import { join } from "node:path";
import { mkdirSync, existsSync } from "node:fs";
import type {
  Memory,
  MemoryInsert,
  MemorySearchResult,
  MemoryStats,
  MemoryCategory,
} from "./types.js";

const MIGRATIONS = `
CREATE TABLE IF NOT EXISTS memories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  content TEXT NOT NULL,
  category TEXT NOT NULL,
  source_pipeline TEXT NOT NULL,
  source_stage TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '[]',
  project_dir TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  superseded_by INTEGER REFERENCES memories(id),
  access_count INTEGER NOT NULL DEFAULT 0
);

CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
  content, category, tags,
  content='memories',
  content_rowid='id'
);

CREATE TRIGGER IF NOT EXISTS memories_ai AFTER INSERT ON memories BEGIN
  INSERT INTO memories_fts(rowid, content, category, tags)
  VALUES (new.id, new.content, new.category, new.tags);
END;

CREATE TRIGGER IF NOT EXISTS memories_au AFTER UPDATE ON memories BEGIN
  INSERT INTO memories_fts(memories_fts, rowid, content, category, tags)
  VALUES ('delete', old.id, old.content, old.category, old.tags);
  INSERT INTO memories_fts(rowid, content, category, tags)
  VALUES (new.id, new.content, new.category, new.tags);
END;

CREATE TRIGGER IF NOT EXISTS memories_ad AFTER DELETE ON memories BEGIN
  INSERT INTO memories_fts(memories_fts, rowid, content, category, tags)
  VALUES ('delete', old.id, old.content, old.category, old.tags);
END;

CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pipeline_name TEXT NOT NULL,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  success INTEGER,
  input_summary TEXT
);

CREATE TABLE IF NOT EXISTS stage_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER NOT NULL,
  stage_name TEXT NOT NULL,
  status TEXT NOT NULL,
  cost_usd REAL,
  turns INTEGER,
  duration_ms INTEGER,
  error TEXT,
  FOREIGN KEY (run_id) REFERENCES runs(id)
);
`;

export class MemoryStore {
  private db: Database;

  constructor(projectDir: string, dbPath?: string) {
    const dir = dbPath
      ? dbPath.replace(/\/[^/]+$/, "")
      : join(projectDir, ".conductor");

    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }

    const fullPath = dbPath ?? join(dir, "memory.db");
    this.db = new Database(fullPath);
    this.db.exec("PRAGMA journal_mode=WAL");
    this.db.exec("PRAGMA foreign_keys=ON");
    this.init();
  }

  private init(): void {
    this.db.exec(MIGRATIONS);
  }

  insert(memory: MemoryInsert): number {
    const stmt = this.db.prepare(`
      INSERT INTO memories (content, category, source_pipeline, source_stage, tags, project_dir)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const result = stmt.run(
      memory.content,
      memory.category,
      memory.sourcePipeline,
      memory.sourceStage,
      JSON.stringify(memory.tags),
      memory.projectDir
    );
    return Number(result.lastInsertRowid);
  }

  search(query: string, limit = 10): MemorySearchResult[] {
    // Sanitize FTS query: escape special chars, add * for prefix matching
    const terms = query
      .replace(/[^\w\s]/g, "")
      .split(/\s+/)
      .filter((t) => t.length > 2)
      .map((t) => `"${t}"`)
      .join(" OR ");

    if (!terms) return [];

    const rows = this.db
      .prepare(
        `
      SELECT m.*, rank
      FROM memories_fts fts
      JOIN memories m ON m.id = fts.rowid
      WHERE memories_fts MATCH ?
        AND m.superseded_by IS NULL
      ORDER BY rank
      LIMIT ?
    `
      )
      .all(terms, limit) as MemoryRow[];

    return rows.map(rowToMemory);
  }

  getByStage(
    stageName: string,
    pipelineName?: string,
    limit = 5
  ): MemorySearchResult[] {
    const query = pipelineName
      ? `SELECT *, 0 as rank FROM memories
         WHERE source_stage = ? AND source_pipeline = ? AND superseded_by IS NULL
         ORDER BY created_at DESC LIMIT ?`
      : `SELECT *, 0 as rank FROM memories
         WHERE source_stage = ? AND superseded_by IS NULL
         ORDER BY created_at DESC LIMIT ?`;

    const params = pipelineName
      ? [stageName, pipelineName, limit]
      : [stageName, limit];

    const rows = this.db.prepare(query).all(...params) as MemoryRow[];
    return rows.map(rowToMemory);
  }

  findSimilar(content: string): MemorySearchResult | null {
    const results = this.search(content, 1);
    // FTS5 rank is negative; closer to 0 = better match
    if (results.length > 0 && results[0].rank > -1.0) {
      return results[0];
    }
    return null;
  }

  supersede(oldId: number, newId: number): void {
    this.db
      .prepare(
        `UPDATE memories SET superseded_by = ?, updated_at = datetime('now') WHERE id = ?`
      )
      .run(newId, oldId);
  }

  incrementAccess(ids: number[]): void {
    if (ids.length === 0) return;
    const placeholders = ids.map(() => "?").join(",");
    this.db
      .prepare(
        `UPDATE memories SET access_count = access_count + 1 WHERE id IN (${placeholders})`
      )
      .run(...ids);
  }

  list(options?: {
    category?: MemoryCategory;
    limit?: number;
    activeOnly?: boolean;
  }): Memory[] {
    const conditions: string[] = [];
    const params: (string | number)[] = [];

    if (options?.activeOnly !== false) {
      conditions.push("superseded_by IS NULL");
    }
    if (options?.category) {
      conditions.push("category = ?");
      params.push(options.category);
    }

    const where =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const limit = options?.limit ?? 50;
    params.push(limit);

    const rows = this.db
      .prepare(
        `SELECT * FROM memories ${where} ORDER BY created_at DESC LIMIT ?`
      )
      .all(...params) as MemoryRow[];

    return rows.map((r) => rowToMemory(r));
  }

  prune(options: { olderThanDays?: number; unused?: boolean }): number {
    const conditions: string[] = ["superseded_by IS NULL"];

    if (options.olderThanDays) {
      conditions.push(
        `created_at < datetime('now', '-${options.olderThanDays} days')`
      );
    }
    if (options.unused) {
      conditions.push("access_count = 0");
    }

    const where = conditions.join(" AND ");
    const result = this.db
      .prepare(`DELETE FROM memories WHERE ${where}`)
      .run();
    return result.changes;
  }

  clear(): number {
    const result = this.db.prepare("DELETE FROM memories").run();
    return result.changes;
  }

  stats(): MemoryStats {
    const total = (
      this.db.prepare("SELECT COUNT(*) as c FROM memories").get() as {
        c: number;
      }
    ).c;
    const active = (
      this.db
        .prepare(
          "SELECT COUNT(*) as c FROM memories WHERE superseded_by IS NULL"
        )
        .get() as { c: number }
    ).c;

    const byCategoryRows = this.db
      .prepare(
        "SELECT category, COUNT(*) as c FROM memories WHERE superseded_by IS NULL GROUP BY category"
      )
      .all() as { category: string; c: number }[];
    const byCategory: Record<string, number> = {};
    for (const row of byCategoryRows) {
      byCategory[row.category] = row.c;
    }

    const byPipelineRows = this.db
      .prepare(
        "SELECT source_pipeline, COUNT(*) as c FROM memories WHERE superseded_by IS NULL GROUP BY source_pipeline"
      )
      .all() as { source_pipeline: string; c: number }[];
    const byPipeline: Record<string, number> = {};
    for (const row of byPipelineRows) {
      byPipeline[row.source_pipeline] = row.c;
    }

    const oldest = this.db
      .prepare("SELECT MIN(created_at) as d FROM memories")
      .get() as { d: string | null };
    const newest = this.db
      .prepare("SELECT MAX(created_at) as d FROM memories")
      .get() as { d: string | null };

    return {
      total,
      active,
      superseded: total - active,
      byCategory,
      byPipeline,
      oldestAt: oldest.d,
      newestAt: newest.d,
    };
  }

  logRun(
    pipelineName: string,
    inputSummary?: string
  ): number {
    const result = this.db
      .prepare(
        "INSERT INTO runs (pipeline_name, input_summary) VALUES (?, ?)"
      )
      .run(pipelineName, inputSummary ?? null);
    return Number(result.lastInsertRowid);
  }

  completeRun(runId: number, success: boolean): void {
    this.db
      .prepare(
        "UPDATE runs SET completed_at = datetime('now'), success = ? WHERE id = ?"
      )
      .run(success ? 1 : 0, runId);
  }

  saveStageResult(
    runId: number,
    stageName: string,
    status: string,
    costUsd?: number,
    turns?: number,
    durationMs?: number,
    error?: string
  ): void {
    this.db
      .prepare(
        `INSERT INTO stage_results (run_id, stage_name, status, cost_usd, turns, duration_ms, error)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(runId, stageName, status, costUsd ?? null, turns ?? null, durationMs ?? null, error ?? null);
  }

  getStageResults(runId: number): StageResultRow[] {
    return this.db
      .prepare(
        `SELECT stage_name, status, cost_usd, turns, duration_ms, error
         FROM stage_results WHERE run_id = ? ORDER BY id ASC`
      )
      .all(runId) as StageResultRow[];
  }

  delete(id: number): boolean {
    const result = this.db.prepare("DELETE FROM memories WHERE id = ?").run(id);
    return result.changes > 0;
  }

  listRuns(limit = 50): RunRow[] {
    return this.db
      .prepare(
        `SELECT id, pipeline_name, started_at, completed_at, success, input_summary
         FROM runs ORDER BY started_at DESC LIMIT ?`
      )
      .all(limit) as RunRow[];
  }

  getRun(id: number): RunRow | null {
    return (
      (this.db
        .prepare(
          `SELECT id, pipeline_name, started_at, completed_at, success, input_summary
           FROM runs WHERE id = ?`
        )
        .get(id) as RunRow | null) ?? null
    );
  }

  close(): void {
    this.db.close();
  }
}

export type RunRow = {
  id: number;
  pipeline_name: string;
  started_at: string;
  completed_at: string | null;
  success: number | null;
  input_summary: string | null;
};

export type StageResultRow = {
  stage_name: string;
  status: string;
  cost_usd: number | null;
  turns: number | null;
  duration_ms: number | null;
  error: string | null;
};

type MemoryRow = {
  id: number;
  content: string;
  category: string;
  source_pipeline: string;
  source_stage: string;
  tags: string;
  project_dir: string;
  created_at: string;
  updated_at: string;
  superseded_by: number | null;
  access_count: number;
  rank?: number;
};

function rowToMemory(row: MemoryRow): MemorySearchResult {
  return {
    id: row.id,
    content: row.content,
    category: row.category as MemoryCategory,
    sourcePipeline: row.source_pipeline,
    sourceStage: row.source_stage,
    tags: JSON.parse(row.tags),
    projectDir: row.project_dir,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    supersededBy: row.superseded_by,
    accessCount: row.access_count,
    rank: row.rank ?? 0,
  };
}
