import type { DatabaseSync } from "node:sqlite";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createServer } from "../src/createServer.js";
import { openDatabase } from "../src/db/client.js";
import { claimNextAudit, createAudit, finishAudit, getAudit, saveCheck } from "../src/db/queries.js";

let db: DatabaseSync;
let client: Client;

beforeEach(async () => {
  db = openDatabase(":memory:");
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: "test", version: "1.0.0" });
  await createServer(db).connect(serverSide);
  await client.connect(clientSide);
});
afterEach(() => client.close());

async function call(name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  const block = result.content[0];
  const text = block?.type === "text" ? block.text : "";
  return { isError: result.isError === true, text };
}

test("offers the four tools", async () => {
  const { tools } = await client.listTools();
  expect(tools.map((tool) => tool.name).sort()).toEqual([
    "compare_audits",
    "get_audit_status",
    "get_report",
    "start_audit",
  ]);
});

test("start_audit queues the page and returns its ID", async () => {
  const { text } = await call("start_audit", { url: "http://93.184.215.14/" });
  const { audit_id } = JSON.parse(text);
  expect(getAudit(db, audit_id)).toMatchObject({ url: "http://93.184.215.14/", status: "queued" });
});

test("start_audit refuses a private address and queues nothing", async () => {
  const { isError, text } = await call("start_audit", { url: "http://127.0.0.1/" });
  expect(isError).toBe(true);
  expect(text).toMatch(/private address/);
  expect(claimNextAudit(db)).toBeUndefined();
});

test("get_audit_status says how far a running audit is", async () => {
  const id = createAudit(db, "https://example.com");
  claimNextAudit(db);
  const { text } = await call("get_audit_status", { audit_id: id });
  expect(JSON.parse(text)).toMatchObject({ audit_id: id, status: "running", progress: 0 });
});

test("get_audit_status mentions the worker while an audit waits", async () => {
  const id = createAudit(db, "https://example.com");
  const { text } = await call("get_audit_status", { audit_id: id });
  expect(JSON.parse(text).next_step).toMatch(/worker/);
});

test("get_report returns the score and issues of a finished audit", async () => {
  const id = createAudit(db, "https://example.com");
  saveCheck(db, id, {
    type: "performance",
    status: "completed",
    result: { type: "performance", score: 57, issues: [{ title: "Slow", severity: "high" }] },
  });
  finishAudit(db, id);
  const { text } = await call("get_report", { audit_id: id });
  expect(JSON.parse(text)).toMatchObject({
    status: "completed",
    checks: [{ type: "performance", score: 57 }],
    issues: [{ check: "performance", title: "Slow", severity: "high" }],
  });
});

test("get_report explains why a failed audit has no scores", async () => {
  const id = createAudit(db, "https://example.com");
  finishAudit(db, id, "Could not open the page");
  const { text } = await call("get_report", { audit_id: id });
  expect(JSON.parse(text)).toMatchObject({ status: "failed", error: "Could not open the page" });
});

test("get_report asks to wait while the audit is not finished", async () => {
  const id = createAudit(db, "https://example.com");
  const { isError, text } = await call("get_report", { audit_id: id });
  expect(isError).toBe(true);
  expect(text).toMatch(/not finished/);
});

test.each(["get_audit_status", "get_report"])("%s reports an unknown ID", async (name) => {
  const { isError, text } = await call(name, { audit_id: "nope" });
  expect(isError).toBe(true);
  expect(text).toMatch(/No audit with ID nope/);
});

function finishedAudit(score: number, url = "https://example.com"): string {
  const id = createAudit(db, url);
  const result = { type: "performance" as const, score, issues: [] };
  saveCheck(db, id, { type: "performance", status: "completed", result });
  finishAudit(db, id);
  return id;
}

test("compare_audits compares with the previous audit of the page by default", async () => {
  const before = finishedAudit(50);
  const after = finishedAudit(80);
  const { text } = await call("compare_audits", { audit_id: after });
  expect(JSON.parse(text)).toMatchObject({
    before: { audit_id: before },
    after: { audit_id: after },
    scores: [{ check: "performance", before: 50, after: 80, change: 30 }],
  });
});

test("compare_audits says when there is nothing to compare with", async () => {
  const { isError, text } = await call("compare_audits", { audit_id: finishedAudit(50) });
  expect(isError).toBe(true);
  expect(text).toMatch(/no earlier completed audit/);
});

test("compare_audits refuses audits of different pages", async () => {
  const other = finishedAudit(50, "https://example.com/other");
  const { isError, text } = await call("compare_audits", {
    audit_id: finishedAudit(80),
    previous_audit_id: other,
  });
  expect(isError).toBe(true);
  expect(text).toMatch(/different pages/);
});
