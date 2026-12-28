// Picks up queued audits one at a time and runs them. Run only one worker:
// on start it fails audits that are still marked as running.
import { setTimeout as sleep } from "node:timers/promises";
import { processNextAudit } from "./core/runAudit.js";
import { openDatabase } from "./db/client.js";
import { failInterruptedAudits, getAudit } from "./db/queries.js";

const POLL_MS = 1000;

const db = openDatabase();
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
  console.error(`${audit?.status}: ${audit?.url} (${id})${audit?.error ? ` ${audit.error}` : ""}`);
}
