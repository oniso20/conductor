import { join } from "node:path";
import { mkdirSync, existsSync } from "node:fs";
import type { ApiContext } from "./routes.js";
import { json } from "./routes.js";

export async function handleExecuteRequest(
  req: Request,
  context: ApiContext
): Promise<Response> {
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  let body: { yaml: string; input?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  if (!body.yaml) {
    return json({ error: "Missing yaml field" }, 400);
  }

  // Write YAML to a temp file
  const tmpDir = join(context.cwd, ".conductor", "tmp");
  if (!existsSync(tmpDir)) {
    mkdirSync(tmpDir, { recursive: true });
  }
  const tmpFile = join(tmpDir, `pipeline-${Date.now()}.yaml`);
  await Bun.write(tmpFile, body.yaml);

  // Build the command
  const args = ["run", "src/cli.ts", "run", tmpFile, "-v"];
  if (body.input) {
    args.push("-i", body.input);
  }

  // Stream output as SSE
  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();

      function send(event: Record<string, unknown>) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      }

      try {
        send({ type: "log", message: `Starting pipeline...` });

        const proc = Bun.spawn(["bun", ...args], {
          cwd: context.cwd,
          stdout: "pipe",
          stderr: "pipe",
          env: { ...process.env as Record<string, string> },
        });

        // Stream stderr (where the logger outputs progress)
        const stderrReader = proc.stderr.getReader();
        const decoder = new TextDecoder();

        // Read stderr in background
        (async () => {
          while (true) {
            const { done, value } = await stderrReader.read();
            if (done) break;
            const text = decoder.decode(value);
            for (const line of text.split("\n")) {
              const trimmed = line.trim();
              if (!trimmed) continue;
              // Strip ANSI codes
              const clean = trimmed.replace(/\x1b\[[0-9;]*m/g, "").replace(/\x1b\[\d+A/g, "").replace(/\x1b\[0J/g, "");
              if (clean.trim()) {
                send({ type: "log", message: clean.trim() });
              }
            }
          }
        })();

        // Collect stdout (final result)
        const stdoutText = await new Response(proc.stdout).text();

        const exitCode = await proc.exited;

        if (exitCode === 0) {
          if (stdoutText.trim()) {
            send({ type: "log", message: `Result: ${stdoutText.trim().slice(0, 200)}` });
          }
          send({ type: "result", success: true });
        } else {
          send({ type: "result", success: false, error: `Exit code ${exitCode}` });
        }
      } catch (err) {
        send({
          type: "result",
          success: false,
          error: err instanceof Error ? err.message : String(err),
        });
      } finally {
        // Clean up temp file
        try { (await import("node:fs")).unlinkSync(tmpFile); } catch {}
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
