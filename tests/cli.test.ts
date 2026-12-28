import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterAll, expect, test } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const folder = mkdtempSync(join(tmpdir(), "auditlens-"));
afterAll(() => rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

const cli = (...args: string[]) =>
  promisify(execFile)(process.execPath, ["--import", "tsx", "src/cli.ts", ...args], {
    cwd: root,
    env: { ...process.env, AUDITLENS_DB_PATH: join(folder, "test.db") },
  });

test("queue prints an ID that report accepts", async () => {
  const id = (await cli("queue", "https://example.com")).stdout.trim();
  const report = JSON.parse((await cli("report", id)).stdout);
  expect(report).toMatchObject({ id, url: "https://example.com/", status: "queued", issues: [] });
}, 20_000);

test("report fails clearly for an unknown ID", async () => {
  await expect(cli("report", "nope")).rejects.toMatchObject({
    code: 1,
    stderr: expect.stringContaining("No audit with ID nope"),
  });
}, 20_000);
