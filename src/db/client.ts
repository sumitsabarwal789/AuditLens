// Opens the database and creates any missing tables.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

// Paths are relative to this file, because an AI app may start the server from any folder.
const schemaPath = fileURLToPath(new URL("./schema.sql", import.meta.url));
const defaultDbPath = fileURLToPath(new URL("../../data/auditlens.db", import.meta.url));

export function getDbPath(): string {
  return process.env.AUDITLENS_DB_PATH || defaultDbPath;
}

export function openDatabase(path = getDbPath()): DatabaseSync {
  if (path !== ":memory:") {
    mkdirSync(dirname(path), { recursive: true });
    // Creates a missing file that other people on this computer cannot read. SQLite gives the files
    // it adds next to it the same rights. On Windows, the rights of the folder count instead.
    writeFileSync(path, "", { flag: "a", mode: 0o600 });
  }

  const db = new DatabaseSync(path);
  // The server and the worker use the same file at the same time:
  // wait for a lock instead of failing, and let reads continue during a write.
  db.exec("PRAGMA busy_timeout = 5000");
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(readFileSync(schemaPath, "utf8"));
  addOwnerColumn(db);
  return db;
}

// Databases from before there were accounts miss this column.
function addOwnerColumn(db: DatabaseSync): void {
  const hasColumn = () =>
    db.prepare("SELECT 1 FROM pragma_table_info('audits') WHERE name = 'owner_id'").get();
  if (hasColumn()) return;
  db.exec("BEGIN IMMEDIATE");
  try {
    // Another AuditLens program may have added it while this one waited.
    if (!hasColumn()) {
      db.exec("ALTER TABLE audits ADD COLUMN owner_id INTEGER REFERENCES users(id)");
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
