export type MemoryCategory =
  | "decision"
  | "pattern"
  | "gotcha"
  | "fact"
  | "error";

export type Memory = {
  id: number;
  content: string;
  category: MemoryCategory;
  sourcePipeline: string;
  sourceStage: string;
  tags: string[];
  projectDir: string;
  createdAt: string;
  updatedAt: string;
  supersededBy: number | null;
  accessCount: number;
};

export type MemoryInsert = {
  content: string;
  category: MemoryCategory;
  sourcePipeline: string;
  sourceStage: string;
  tags: string[];
  projectDir: string;
};

export type MemorySearchResult = Memory & {
  rank: number;
};

export type MemoryConfig = {
  enabled: boolean;
  extraction: "raw" | "llm";
  maxInjectTokens: number;
  dbPath?: string;
};

export type MemoryStats = {
  total: number;
  active: number;
  superseded: number;
  byCategory: Record<string, number>;
  byPipeline: Record<string, number>;
  oldestAt: string | null;
  newestAt: string | null;
};

export const DEFAULT_MEMORY_CONFIG: MemoryConfig = {
  enabled: true,
  extraction: "llm",
  maxInjectTokens: 2000,
};
