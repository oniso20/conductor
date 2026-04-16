import { resolve, join } from "node:path";
import { cpSync } from "node:fs";

const ROOT = resolve(import.meta.dir, "../..");

export async function buildUI(): Promise<void> {
  const outdir = join(ROOT, "dist/ui");

  const result = await Bun.build({
    entrypoints: [join(ROOT, "src/ui/app/index.tsx")],
    outdir,
    target: "browser",
    format: "esm",
    splitting: false,
    minify: process.env.NODE_ENV === "production",
    define: {
      "process.env.NODE_ENV": JSON.stringify(process.env.NODE_ENV ?? "development"),
    },
  });

  if (!result.success) {
    console.error("Build failed:");
    for (const log of result.logs) {
      console.error(log);
    }
    throw new Error("UI build failed");
  }

  // Copy index.html to dist
  cpSync(
    join(ROOT, "src/ui/app/index.html"),
    join(outdir, "index.html")
  );
}

// Run directly
if (import.meta.main) {
  await buildUI();
  console.log("UI built to dist/ui/");
}
