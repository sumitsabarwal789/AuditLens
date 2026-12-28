import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, test } from "vitest";
import { openDatabase } from "../src/db/client.js";
import {
  claimNextAudit,
  createAudit,
  finishAudit,
  getPreviousAuditId,
  listAudits,
} from "../src/db/queries.js";
import { createWebServer } from "../src/web/server.js";

const ana = { email: "ana@example.com", password: "correct horse" };
const ben = { email: "ben@example.com", password: "battery staple" };

let db: DatabaseSync;
let server: ReturnType<typeof createWebServer>;
let address: string;

beforeEach(async () => {
  db = openDatabase(":memory:");
  server = createWebServer(db);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => {
  server.closeAllConnections();
  server.close();
});

const get = async (path: string, cookie = "") =>
  (await fetch(address + path, { headers: { cookie } })).json() as Promise<any>;
const post = (path: string, body: unknown, cookie = "") =>
  fetch(address + path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });
const cookieOf = (response: Response) => response.headers.get("set-cookie")?.split(";")[0] ?? "";
const signUp = async (person: typeof ana) => cookieOf(await post("/api/signup", person));

test("signing up logs you in, and logging out ends it", async () => {
  expect(await get("/api/me")).toMatchObject({ user: null });
  const response = await post("/api/signup", { ...ana, email: " Ana@Example.com " });
  expect(response.status).toBe(201);
  const cookie = cookieOf(response);
  expect(await get("/api/me", cookie)).toMatchObject({ user: { email: "ana@example.com" } });

  await post("/api/logout", {}, cookie);
  expect(await get("/api/me", cookie)).toMatchObject({ user: null });
});

test("logs in with the right password only", async () => {
  await signUp(ana);
  const response = await post("/api/login", { ...ana, email: "ANA@example.com" });
  expect(response.status).toBe(200);
  expect(await get("/api/me", cookieOf(response))).toMatchObject({ user: { email: ana.email } });

  // The same answer for both, so it does not reveal who has an account.
  const wrong = await post("/api/login", { ...ana, password: "wrong horse" });
  const unknown = await post("/api/login", ben);
  expect([wrong.status, unknown.status]).toEqual([401, 401]);
  expect(await wrong.json()).toEqual(await unknown.json());
  expect(cookieOf(wrong)).toBe("");
});

test.each([
  [{ email: "ana", password: ana.password }, 400, /email/],
  [{ email: ana.email, password: "short" }, 400, /8 characters/],
  [{ email: ana.email }, 400, /password/],
])("explains why %j cannot sign up", async (person, status, message) => {
  const response = await post("/api/signup", person);
  expect(response.status).toBe(status);
  expect(((await response.json()) as { error: string }).error).toMatch(message);
});

test("an email can have only one account", async () => {
  await signUp(ana);
  const response = await post("/api/signup", { ...ana, password: "another password" });
  expect(response.status).toBe(409);
  expect((await post("/api/login", ana)).status).toBe(200);
});

test("stops guessing a password after ten tries", async () => {
  await signUp(ana);
  const guesses = Array.from({ length: 10 }, () =>
    post("/api/login", { ...ana, password: "wrong horse" }),
  );
  expect((await Promise.all(guesses)).every(({ status }) => status === 401)).toBe(true);
  expect((await post("/api/login", ana)).status).toBe(429);
}, 30_000);

test("limits new accounts", async () => {
  const join = (n: number) => post("/api/signup", { ...ana, email: `ana${n}@example.com` });
  const first = await Promise.all(Array.from({ length: 10 }, (_, n) => join(n)));
  expect(first.every(({ status }) => status === 201)).toBe(true);
  expect((await join(10)).status).toBe(429);
}, 30_000);

test("keeps passwords and logins out of the database, and the cookie out of scripts", async () => {
  const response = await post("/api/signup", ana);
  const saved = JSON.stringify([
    db.prepare("SELECT * FROM users").all(),
    db.prepare("SELECT * FROM sessions").all(),
  ]);
  expect(saved).not.toContain(ana.password);
  expect(saved).not.toContain(cookieOf(response).split("=")[1]);
  expect(response.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Strict/);
});

test("a login ends after a month", async () => {
  const cookie = await signUp(ana);
  db.exec("UPDATE sessions SET expires_at = datetime('now', '-1 second')");
  expect(await get("/api/me", cookie)).toMatchObject({ user: null });
});

test("audits need an account", async () => {
  const id = createAudit(db, "https://example.com");
  const response = await post("/api/audits", { url: "93.184.215.14" });
  expect(response.status).toBe(401);
  expect(claimNextAudit(db)?.id).toBe(id); // the refused one is not in the queue
  expect(claimNextAudit(db)).toBeUndefined();
  for (const path of ["/api/audits", `/api/audits/${id}`]) {
    expect((await fetch(address + path)).status).toBe(401);
  }
});

test("people see their own audits and those of this computer, not each other's", async () => {
  const [anaCookie, benCookie] = [await signUp(ana), await signUp(ben)];
  const url = "https://93.184.215.14/";
  const start = async (cookie: string) =>
    ((await (await post("/api/audits", { url }, cookie)).json()) as { id: string }).id;
  const shared = createAudit(db, url); // for example from an AI app, which has no account
  const [anas, bens] = [await start(anaCookie), await start(benCookie)];

  const ids = async (cookie: string) =>
    (await get("/api/audits", cookie)).map(({ id }: { id: string }) => id);
  expect(await ids(anaCookie)).toEqual([anas, shared]);
  expect(await ids(benCookie)).toEqual([bens, shared]);
  expect((await get(`/api/audits/${anas}`, anaCookie)).id).toBe(anas);
  expect(await get(`/api/audits/${anas}`, benCookie)).toEqual({ error: "Not found" });

  // All three are of the same page, but nobody is compared with someone else's audit.
  for (const id of [shared, anas, bens]) finishAudit(db, id);
  expect(getPreviousAuditId(db, bens)).toBe(shared);
  expect(getPreviousAuditId(db, shared)).toBeUndefined();
});

test("a database from before accounts keeps its audits", () => {
  const folder = mkdtempSync(join(tmpdir(), "auditlens-"));
  const path = join(folder, "old.db");
  try {
    const old = openDatabase(path);
    const id = createAudit(old, "https://example.com");
    old.exec("ALTER TABLE audits DROP COLUMN owner_id; DROP TABLE sessions; DROP TABLE users;");
    old.close();

    const updated = openDatabase(path);
    expect(listAudits(updated).map((audit) => audit.id)).toEqual([id]);
    updated.close();
    openDatabase(path).close(); // opening it again changes nothing
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
