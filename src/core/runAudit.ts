// Runs every check on one page. One failed check must not stop the others.
import type { DatabaseSync } from "node:sqlite";
import { checkPerformance } from "../checks/performance.js";
import type { CheckOutcome, CheckResult, CheckType } from "../checks/types.js";
import { claimNextAudit, finishAudit, saveCheck, setProgress } from "../db/queries.js";

export type Checks = Partial<Record<CheckType, (url: string) => Promise<CheckResult>>>;

// Step 5 adds the other checks here.
const allChecks: Checks = { performance: checkPerformance };

/** Yields each outcome when it is ready. Checks run one at a time, so they don't slow each other's timings. */
export async function* runAudit(url: string, checks = allChecks): AsyncGenerator<CheckOutcome> {
  for (const [name, check] of Object.entries(checks)) {
    const type = name as CheckType;
    try {
      yield { type, status: "completed", result: await check(url) };
    } catch (error) {
      yield { type, status: "failed", error: error instanceof Error ? error.message : String(error) };
    }
  }
}

/** Runs the oldest waiting audit, saves its results and returns its ID, if there was one. */
export async function processNextAudit(
  db: DatabaseSync,
  checks = allChecks,
): Promise<string | undefined> {
  const audit = claimNextAudit(db);
  if (!audit) return undefined;

  const total = Object.keys(checks).length;
  const errors: string[] = [];
  let done = 0;
  for await (const outcome of runAudit(audit.url, checks)) {
    saveCheck(db, audit.id, outcome);
    if (outcome.status === "failed") errors.push(outcome.error);
    done++;
    setProgress(db, audit.id, Math.round((done / total) * 100));
  }

  // A partly failed audit still has useful results, so only fail it when nothing worked.
  finishAudit(db, audit.id, errors.length === total ? errors.join("; ") : undefined);
  return audit.id;
}
