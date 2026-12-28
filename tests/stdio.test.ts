import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { expect, test } from "vitest";

const fromRoot = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

test("the server starts from any folder, as an AI app would start it", async () => {
  const folder = mkdtempSync(join(tmpdir(), "auditlens-"));
  const client = new Client({ name: "test", version: "1.0.0" });
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [fromRoot("node_modules/tsx/dist/cli.mjs"), fromRoot("src/server.ts")],
        cwd: folder,
        env: { AUDITLENS_DB_PATH: join(folder, "test.db") },
        stderr: "ignore",
      }),
    );
    expect((await client.listTools()).tools).toHaveLength(3);
  } finally {
    await client.close();
    rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}, 20_000);
