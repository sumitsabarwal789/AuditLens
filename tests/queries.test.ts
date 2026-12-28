import { beforeEach, expect, test } from "vitest";
import type { DatabaseSync } from "node:sqlite";
import { openDatabase } from "../src/db/client.js";
import * as queries from "../src/db/queries.js";

let db: DatabaseSync;
beforeEach(() => {
  db = openDatabase(":memory:");
});

test("a new audit waits in the queue", () => {
  const id = queries.createAudit(db, "https://example.com");
  expect(queries.getAudit(db, id)).toMatchObject({
    id,
    url: "https://example.com/",
    status: "queued",
    progress: 0,
    error: null,
  });
});

test("audits of the same page share one site", () => {
  queries.createAudit(db, "https://example.com");
  queries.createAudit(db, "https://EXAMPLE.com/");
  expect(db.prepare("SELECT url FROM sites").all()).toHaveLength(1);
});

test("does not queue text that is not a URL", () => {
  expect(() => queries.createAudit(db, "not a url")).toThrow(/Not a valid URL/);
});

test("claims the oldest audit first, and each one only once", () => {
  const first = queries.createAudit(db, "https://example.com/1");
  const second = queries.createAudit(db, "https://example.com/2");
  expect(queries.claimNextAudit(db)).toEqual({ id: first, url: "https://example.com/1" });
  expect(queries.claimNextAudit(db)).toEqual({ id: second, url: "https://example.com/2" });
  expect(queries.claimNextAudit(db)).toBeUndefined();
  expect(queries.getAudit(db, first)?.status).toBe("running");
});

test("the report has the saved scores and issues", () => {
  const id = queries.createAudit(db, "https://example.com");
  queries.saveCheck(db, id, {
    type: "performance",
    status: "completed",
    result: {
      type: "performance",
      score: 57,
      issues: [
        { title: "Slow", severity: "critical", element: "main > img", howToFix: "Shrink it" },
        { title: "Unused CSS", severity: "low" },
      ],
    },
  });
  queries.saveCheck(db, id, { type: "seo", status: "failed", error: "Timed out" });

  expect(queries.getReport(db, id)).toMatchObject({
    id,
    checks: [
      { type: "performance", status: "completed", score: 57, error: null },
      { type: "seo", status: "failed", score: null, error: "Timed out" },
    ],
    issues: [
      {
        check: "performance",
        title: "Slow",
        severity: "critical",
        element: "main > img",
        howToFix: "Shrink it",
      },
      { check: "performance", title: "Unused CSS", severity: "low", element: null, howToFix: null },
    ],
  });
});

test("saves nothing when one issue of a check cannot be saved", () => {
  const id = queries.createAudit(db, "https://example.com");
  const badIssue = { title: "Bad", severity: "unknown" as "low" };
  expect(() =>
    queries.saveCheck(db, id, {
      type: "seo",
      status: "completed",
      result: { type: "seo", score: 50, issues: [badIssue] },
    }),
  ).toThrow(/CHECK/);
  expect(queries.getReport(db, id)?.checks).toEqual([]);
});

test("a finished audit is completed, or failed when there is an error", () => {
  const good = queries.createAudit(db, "https://example.com/1");
  const bad = queries.createAudit(db, "https://example.com/2");
  queries.finishAudit(db, good);
  queries.finishAudit(db, bad, "Could not open the page");
  expect(queries.getAudit(db, good)).toMatchObject({ status: "completed", progress: 100 });
  expect(queries.getAudit(db, good)?.finishedAt).toBeTruthy();
  expect(queries.getAudit(db, bad)).toMatchObject({
    status: "failed",
    error: "Could not open the page",
  });
});

test("fails audits that a stopped worker left running, and no others", () => {
  const running = queries.createAudit(db, "https://example.com/1");
  queries.claimNextAudit(db);
  const queued = queries.createAudit(db, "https://example.com/2");
  expect(queries.failInterruptedAudits(db)).toBe(1);
  expect(queries.getAudit(db, running)).toMatchObject({
    status: "failed",
    error: expect.stringMatching(/worker stopped/),
  });
  expect(queries.getAudit(db, queued)?.status).toBe("queued");
});

test("an unknown audit has no status and no report", () => {
  expect(queries.getAudit(db, "nope")).toBeUndefined();
  expect(queries.getReport(db, "nope")).toBeUndefined();
});

test("the previous audit is the last completed one of the same page", () => {
  const url = "https://example.com/";
  const older = queries.createAudit(db, url);
  const previous = queries.createAudit(db, url);
  const failed = queries.createAudit(db, url);
  const otherPage = queries.createAudit(db, "https://example.com/other");
  const current = queries.createAudit(db, url);
  const later = queries.createAudit(db, url);
  for (const id of [older, previous, otherPage, current, later]) queries.finishAudit(db, id);
  queries.finishAudit(db, failed, "Broke");
  expect(queries.getPreviousAuditId(db, current)).toBe(previous);
  expect(queries.getPreviousAuditId(db, older)).toBeUndefined();
});
