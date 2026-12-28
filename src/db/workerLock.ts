// Makes sure that only one worker uses a database at a time.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getDbPath } from "./client.js";

/** Returns a function that releases the lock, or undefined when another worker has it. */
export function acquireWorkerLock(dbPath = getDbPath()): (() => void) | undefined {
  mkdirSync(dirname(dbPath), { recursive: true });
  // An open transaction on a file of its own. Windows, macOS and Linux all end it when the
  // worker stops for any reason, so a crash never leaves a lock behind.
  const lock = new DatabaseSync(`${dbPath}.worker-lock`);
  try {
    lock.exec("BEGIN EXCLUSIVE");
  } catch (error) {
    lock.close();
    if (error instanceof Error && error.message.includes("locked")) return undefined;
    throw error;
  }
  return () => lock.close();
}
