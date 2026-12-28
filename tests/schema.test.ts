import { expect, test } from "vitest";
import { openDatabase } from "../src/db/client.js";

test("creates the tables", () => {
  const db = openDatabase(":memory:");
  const rows = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all();
  expect(rows.map((row) => row.name)).toEqual(["audits", "checks", "issues", "sessions", "sites", "users"]);
});

test("a new audit starts as queued", () => {
  const db = openDatabase(":memory:");
  db.exec("INSERT INTO sites (id, url) VALUES (1, 'https://example.com')");
  db.exec("INSERT INTO audits (id, site_id) VALUES ('a1', 1)");
  expect(db.prepare("SELECT status, progress FROM audits").get()).toMatchObject({
    status: "queued",
    progress: 0,
  });
});

test("rejects an audit for a site that does not exist", () => {
  const db = openDatabase(":memory:");
  expect(() => db.exec("INSERT INTO audits (id, site_id) VALUES ('a1', 99)")).toThrow(
    /FOREIGN KEY/,
  );
});
