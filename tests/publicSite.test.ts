// AuditLens on the internet, where visitors can run audits as guests.
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, test } from "vitest";
import { openDatabase } from "../src/db/client.js";
import { claimNextAudit, createAudit, deleteOldGuests, finishAudit } from "../src/db/queries.js";
import { queueSamples } from "../src/web/samples.js";
import { createWebServer } from "../src/web/server.js";

const ORIGIN = "https://audit.example";
const page = { url: "93.184.215.14" };

let db: DatabaseSync;
let server: ReturnType<typeof createWebServer>;

beforeEach(async () => {
  db = openDatabase(":memory:");
  server = createWebServer(db, undefined, ORIGIN);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
});
afterEach(() => {
  server.closeAllConnections();
  server.close();
});

// fetch does not let a program choose the host.
function send(path: string, options: { headers?: Record<string, string>; body?: unknown } = {}) {
  return new Promise<{ status: number; body: any; cookie: string; headers: any }>((done, fail) => {
    const { port } = server.address() as AddressInfo;
    request(
      {
        host: "127.0.0.1",
        port,
        path,
        method: options.body ? "POST" : "GET",
        headers: {
          host: "audit.example",
          ...(options.body ? { origin: ORIGIN, "content-type": "application/json" } : {}),
          ...options.headers,
        },
      },
      async (res) => {
        let text = "";
        for await (const part of res.setEncoding("utf8")) text += part;
        const setCookie = res.headers["set-cookie"]?.[0] ?? "";
        done({
          status: res.statusCode ?? 0,
          body: JSON.parse(text),
          cookie: setCookie.split(";")[0] ?? "",
          headers: res.headers,
        });
      },
    )
      .on("error", fail)
      .end(options.body ? JSON.stringify(options.body) : undefined);
  });
}
const start = (address: string, cookie = "") =>
  send("/api/audits", { body: page, headers: { "x-real-ip": address, cookie } });

test("answers under its own name only, except to say that it runs", async () => {
  expect((await send("/api/me")).body).toEqual({ user: null, allowsGuests: true });
  for (const host of ["evil.example", "localhost"]) {
    expect((await send("/api/me", { headers: { host } })).status).toBe(403);
    expect((await send("/health", { headers: { host } })).status).toBe(200);
  }
  const origin = "https://evil.example";
  expect((await send("/api/audits", { body: page, headers: { origin } })).status).toBe(403);
});

test("a guest runs an audit that other visitors cannot see", async () => {
  const { status, body, cookie, headers } = await start("1.1.1.1");
  expect(status).toBe(201);
  expect(headers["set-cookie"][0]).toMatch(/^__Host-.*HttpOnly; SameSite=Strict; Secure$/);
  expect(headers["strict-transport-security"]).toBeTruthy();

  expect((await send("/api/me", { headers: { cookie } })).body.user).toBeNull();
  expect((await send("/api/audits", { headers: { cookie } })).body).toMatchObject([body]);
  expect((await send("/api/audits")).body).toEqual([]);
  expect((await send(`/api/audits/${body.id}`)).status).toBe(404);
});

test("everyone sees the samples, which are only added once", async () => {
  queueSamples(db);
  queueSamples(db);
  const { body } = await send("/api/audits");
  expect(body).toHaveLength(3);
  expect((await send(`/api/audits/${body[0].id}`)).status).toBe(200);
});

test("an account takes over the audits of the guest, and nobody logs in as a guest", async () => {
  const guest = await start("1.1.1.1");
  const ana = { email: "ana@example.com", password: "correct horse" };
  const { cookie } = await send("/api/signup", { body: ana, headers: { cookie: guest.cookie } });
  expect((await send("/api/audits", { headers: { cookie } })).body).toMatchObject([guest.body]);
  expect((await send("/api/audits", { headers: { cookie: guest.cookie } })).body).toEqual([]);

  const { email } = db.prepare("SELECT email FROM users WHERE email LIKE 'guest:%'").get()!;
  const login = await send("/api/login", { body: { email, password: "anything" } });
  expect(login.status).toBe(401);
});

test("limits the audits of a guest, of an address and in the queue", async () => {
  const { cookie } = await start("1.1.1.1");
  expect((await start("1.1.1.1", cookie)).status).toBe(201);
  expect((await start("1.1.1.1", cookie)).body.error).toMatch(/2 audits waiting/);

  for (let i = 0; i < 3; i++) expect((await start("1.1.1.1")).status).toBe(201);
  expect((await start("1.1.1.1")).body.error).toMatch(/five audits an hour/);
  expect((await start("2.2.2.2")).status).toBe(201);

  for (let i = 0; i < 9; i++) createAudit(db, "https://example.com");
  expect((await start("3.3.3.3")).status).toBe(503);
});

test("forgets guests who cannot come back, but not their running audits", async () => {
  await start("1.1.1.1");
  const sample = createAudit(db, "https://example.com");
  db.exec("UPDATE sessions SET expires_at = datetime('now', '-1 second')");
  const running = claimNextAudit(db)!.id;
  const ids = () => db.prepare("SELECT id FROM audits").all().map(({ id }) => id);
  deleteOldGuests(db);
  expect(ids()).toHaveLength(2);
  finishAudit(db, running);
  deleteOldGuests(db);
  expect(ids()).toEqual([sample]);
  expect(db.prepare("SELECT * FROM users").all()).toEqual([]);
});
