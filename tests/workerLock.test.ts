import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { acquireWorkerLock } from "../src/db/workerLock.js";

test("only one worker at a time can use a database", () => {
  const folder = mkdtempSync(join(tmpdir(), "auditlens-"));
  try {
    const path = join(folder, "test.db");
    const release = acquireWorkerLock(path);
    expect(release).toBeTypeOf("function");
    expect(acquireWorkerLock(path)).toBeUndefined();
    release?.();
    const releaseAgain = acquireWorkerLock(path);
    expect(releaseAgain).toBeTypeOf("function");
    releaseAgain?.();
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
