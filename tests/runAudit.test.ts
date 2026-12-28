import { expect, test } from "vitest";
import type { CheckResult } from "../src/checks/types.js";
import { type Checks, processNextAudit, runAudit } from "../src/core/runAudit.js";
import { openDatabase } from "../src/db/client.js";
import { createAudit, getAudit, getReport } from "../src/db/queries.js";

const passes = async (): Promise<CheckResult> => ({ type: "seo", score: 90, issues: [] });
const fails = async (): Promise<CheckResult> => {
  throw new Error("Chrome crashed");
};

test("one failed check does not stop the others", async () => {
  const outcomes = [];
  for await (const outcome of runAudit("https://example.com/", { performance: fails, seo: passes })) {
    outcomes.push(outcome);
  }
  expect(outcomes).toEqual([
    { type: "performance", status: "failed", error: "Chrome crashed" },
    { type: "seo", status: "completed", result: { type: "seo", score: 90, issues: [] } },
  ]);
});

async function processOne(checks: Checks) {
  const db = openDatabase(":memory:");
  const id = createAudit(db, "https://example.com");
  expect(await processNextAudit(db, checks)).toBe(id);
  return { db, id };
}

test("saves every check of a waiting audit and completes it", async () => {
  const { db, id } = await processOne({ performance: fails, seo: passes });
  expect(getReport(db, id)).toMatchObject({
    status: "completed",
    progress: 100,
    checks: [
      { type: "performance", status: "failed" },
      { type: "seo", status: "completed", score: 90 },
    ],
  });
});

test("fails the audit when every check failed", async () => {
  const { db, id } = await processOne({ performance: fails });
  expect(getAudit(db, id)).toMatchObject({ status: "failed", error: "Chrome crashed" });
});

test("shows progress between checks", async () => {
  const db = openDatabase(":memory:");
  const id = createAudit(db, "https://example.com");
  let progress: number | undefined;
  await processNextAudit(db, {
    performance: passes,
    seo: async () => {
      progress = getAudit(db, id)?.progress;
      return passes();
    },
  });
  expect(progress).toBe(50);
});

test("does nothing when no audit is waiting", async () => {
  expect(await processNextAudit(openDatabase(":memory:"), {})).toBeUndefined();
});

test("ranks issues of all checks together", async () => {
  const { db, id } = await processOne({
    performance: async () => ({
      type: "performance",
      score: 90,
      issues: [{ title: "Unused CSS", severity: "low" }],
    }),
    links: async () => ({
      type: "links",
      score: 80,
      issues: [{ title: "Broken link (404)", severity: "high" }],
    }),
  });
  expect(getReport(db, id)?.issues.map((issue) => issue.title)).toEqual([
    "Broken link (404)",
    "Unused CSS",
  ]);
});
