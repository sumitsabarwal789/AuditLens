// Picks up queued audits one at a time and runs them, until the program stops.
import type { DatabaseSync } from "node:sqlite";
import { setTimeout as sleep } from "node:timers/promises";
import { failInterruptedAudits, getAudit } from "../db/queries.js";
import { acquireWorkerLock } from "../db/workerLock.js";
import { processNextAudit } from "./runAudit.js";

const POLL_MS = 1000;

/** Returns only when another worker is already running. */
export async function runWorker(db: DatabaseSync): Promise<void> {
  const release = acquireWorkerLock();
  if (!release) return;
  try {
    // No other worker is running, so an audit that still says so was left behind.
    const interrupted = failInterruptedAudits(db);
    if (interrupted > 0) console.error(`Marked ${interrupted} interrupted audit(s) as failed.`);
    console.error("Worker ready. Press Ctrl+C to stop.");

    while (true) {
      const id = await processNextAudit(db);
      if (!id) {
        await sleep(POLL_MS);
        continue;
      }
      const audit = getAudit(db, id);
      const error = audit?.error ? ` ${audit.error}` : "";
      console.error(`${audit?.status}: ${audit?.url} (${id})${error}`);
    }
  } finally {
    release();
  }
}
