import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { CheckType, Issue } from "../src/checks/types.js";
import { openDatabase } from "../src/db/client.js";
import {
  claimNextAudit,
  createAudit,
  createSession,
  createUser,
  finishAudit,
  saveCheck,
} from "../src/db/queries.js";
import { createWebServer } from "../src/web/server.js";

let db: DatabaseSync;
let server: ReturnType<typeof createWebServer>;
let port: number;
let pageFolder: string;

// These tests are about audits, so someone is logged in. See accounts.test.ts for logging in.
const cookie = "auditlens-session=test";

beforeEach(async () => {
  db = openDatabase(":memory:");
  const user = createUser(db, "ana@example.com", "unused")!;
  createSession(db, user.id, createHash("sha256").update("test").digest("hex"), 1);
  pageFolder = mkdtempSync(join(tmpdir(), "auditlens-")); // stands in for the built page
  for (const name of ["index.html", "app.js", "style.css", "style.woff2"]) {
    writeFileSync(join(pageFolder, name), name);
  }
  server = createWebServer(db, pageFolder);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  port = (server.address() as AddressInfo).port;
});
afterEach(() => {
  server.closeAllConnections();
  server.close();
  rmSync(pageFolder, { recursive: true, force: true });
});

const get = (path: string) => fetch(`http://127.0.0.1:${port}${path}`, { headers: { cookie } });
const post = (body: string, headers: Record<string, string> = {}) =>
  fetch(`http://127.0.0.1:${port}/api/audits`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie, ...headers },
    body,
  });

function finishedAudit(type: CheckType, score: number, issues: Issue[] = []): string {
  const id = createAudit(db, "https://example.com");
  saveCheck(db, id, { type, status: "completed", result: { type, score, issues } });
  finishAudit(db, id);
  return id;
}

test.each([
  ["/", "text/html"],
  ["/app.js", "text/javascript"],
  ["/style.css", "text/css"],
  ["/style.woff2", "font/woff2"],
])("serves %s", async (path, type) => {
  const response = await get(path);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain(type);
  expect(response.headers.get("content-security-policy")).toContain("default-src 'none'");
});

test.each(["/package.json", "/..%2f..%2fpackage.json", "/api/nope"])(
  "does not serve %s",
  async (path) => {
    expect((await get(path)).status).toBe(404);
  },
);

test("starts an audit, and accepts an address without https", async () => {
  const response = await post(JSON.stringify({ url: " 93.184.215.14/pricing " }));
  expect(response.status).toBe(201);
  const { id } = (await response.json()) as { id: string };
  expect(claimNextAudit(db)).toEqual({ id, url: "https://93.184.215.14/pricing" });
});

test.each([
  ["localhost:3000", /private address/],
  ["", /Enter the address/],
  ["not a url", /Not a valid URL/],
  ["ftp://example.com", /http/],
])("explains why %j cannot be audited", async (url, message) => {
  const response = await post(JSON.stringify({ url }));
  expect(response.status).toBe(400);
  expect(((await response.json()) as { error: string }).error).toMatch(message);
  expect(claimNextAudit(db)).toBeUndefined();
});

test("rejects a body that is not JSON", async () => {
  expect((await post("{")).status).toBe(400);
});

test("other websites cannot start audits", async () => {
  const body = JSON.stringify({ url: "93.184.215.14" });
  expect((await post(body, { origin: "https://evil.example" })).status).toBe(403);
  expect((await post(body, { "content-type": "text/plain" })).status).toBe(415);
  expect(claimNextAudit(db)).toBeUndefined();
});

test.each([
  ["cross-site", 403],
  ["same-site", 403], // another port of this computer
  ["same-origin", 200],
])("answers a %s request for data with %i", async (site, status) => {
  const headers = { cookie, "sec-fetch-site": site };
  // fetch does not let a program set this header.
  const answer = (path: string) =>
    new Promise((done) => {
      request({ host: "127.0.0.1", port, path, headers }, (res) => {
        res.resume();
        done(res.statusCode);
      }).end();
    });
  expect(await answer("/api/audits")).toBe(status);
  expect(await answer("/")).toBe(200); // a link to the page keeps working
});

test("a person can have ten unfinished audits", async () => {
  const start = () => post(JSON.stringify({ url: "93.184.215.14" }));
  for (let i = 0; i < 10; i++) expect((await start()).status).toBe(201);
  expect((await start()).status).toBe(429);
  finishAudit(db, claimNextAudit(db)!.id);
  expect((await start()).status).toBe(201);
});

test("stops a flood of requests", async () => {
  const statuses = [];
  for (let i = 0; i < 601; i++) {
    const response = await get("/api/nope");
    await response.text();
    statuses.push(response.status);
  }
  expect(statuses.indexOf(429)).toBe(600);
  expect((await get("/")).status).toBe(200);
}, 30_000);

test("does not answer under another host name", async () => {
  const status = await new Promise((done) => {
    request({ host: "127.0.0.1", port, headers: { host: "evil.example" } }, (res) => {
      res.resume();
      done(res.statusCode);
    }).end();
  });
  expect(status).toBe(403);
});

test("gives an audit's report with what changed since the previous one", async () => {
  finishedAudit("seo", 80, [{ title: "No description", severity: "medium" }]);
  const id = finishedAudit("seo", 90, [{ title: "No title", severity: "medium" }]);
  expect(await (await get(`/api/audits/${id}`)).json()).toMatchObject({
    id,
    checks: [{ type: "seo", score: 90 }],
    issues: [{ title: "No title" }],
    comparison: {
      scores: [{ check: "seo", before: 80, after: 90, change: 10 }],
      fixed: [{ title: "No description" }],
      new: [{ title: "No title" }],
    },
  });
});

test("a first audit has nothing to compare with", async () => {
  const id = finishedAudit("seo", 80);
  expect(await (await get(`/api/audits/${id}`)).json()).toMatchObject({ comparison: null });
});

test("an unknown audit is not found", async () => {
  expect((await get("/api/audits/nope")).status).toBe(404);
});

test("lists earlier audits with their scores, newest first", async () => {
  const older = finishedAudit("seo", 80);
  const newer = createAudit(db, "https://example.com/new");
  expect(await (await get("/api/audits")).json()).toMatchObject([
    { id: newer, url: "https://example.com/new", status: "queued", scores: {} },
    { id: older, status: "completed", scores: { seo: 80 } },
  ]);
});
