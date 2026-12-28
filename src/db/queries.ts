// All reads and writes to the database go here, so no other file contains SQL.
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { CheckOutcome, CheckType, Severity } from "../checks/types.js";

export interface Audit {
  id: string;
  url: string;
  status: "queued" | "running" | "completed" | "failed";
  progress: number;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface ReportIssue {
  title: string;
  severity: Severity;
  element: string | null;
  howToFix: string | null;
}

export interface ReportCheck {
  type: CheckType;
  status: "completed" | "failed";
  score: number | null;
  error: string | null;
  issues: ReportIssue[];
}

export interface Report extends Audit {
  checks: ReportCheck[];
}

/** Puts a page in the queue and returns the audit's ID. */
export function createAudit(db: DatabaseSync, url: string): string {
  if (!URL.canParse(url)) throw new Error(`Not a valid URL: ${url}`);
  const pageUrl = new URL(url).href;
  const id = randomUUID();
  inTransaction(db, () => {
    db.prepare("INSERT INTO sites (url) VALUES (?) ON CONFLICT (url) DO NOTHING").run(pageUrl);
    db.prepare("INSERT INTO audits (id, site_id) SELECT ?, id FROM sites WHERE url = ?").run(
      id,
      pageUrl,
    );
  });
  return id;
}

/** Marks the oldest waiting audit as running and returns it. One statement, so no audit is claimed twice. */
export function claimNextAudit(db: DatabaseSync): { id: string; url: string } | undefined {
  const row = db
    .prepare(
      `UPDATE audits SET status = 'running'
       WHERE id = (SELECT id FROM audits WHERE status = 'queued' ORDER BY created_at, rowid LIMIT 1)
       RETURNING id, (SELECT url FROM sites WHERE sites.id = site_id) AS url`,
    )
    .get();
  return row && { id: String(row.id), url: String(row.url) };
}

export function saveCheck(db: DatabaseSync, auditId: string, outcome: CheckOutcome): void {
  const score = outcome.status === "completed" ? outcome.result.score : null;
  const error = outcome.status === "failed" ? outcome.error : null;
  const issues = outcome.status === "completed" ? outcome.result.issues : [];

  inTransaction(db, () => {
    const { lastInsertRowid: checkId } = db
      .prepare("INSERT INTO checks (audit_id, type, status, score, error) VALUES (?, ?, ?, ?, ?)")
      .run(auditId, outcome.type, outcome.status, score, error);
    const insertIssue = db.prepare(
      `INSERT INTO issues (check_id, title, severity, element, how_to_fix, priority)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    // Checks return their worst issue first. Step 5 replaces this with a priority across checks.
    issues.forEach((issue, index) => {
      insertIssue.run(
        checkId,
        issue.title,
        issue.severity,
        issue.element ?? null,
        issue.howToFix ?? null,
        index + 1,
      );
    });
  });
}

export function setProgress(db: DatabaseSync, auditId: string, progress: number): void {
  db.prepare("UPDATE audits SET progress = ? WHERE id = ?").run(progress, auditId);
}

/** Completes the audit, or fails it when there is an error. */
export function finishAudit(db: DatabaseSync, auditId: string, error?: string): void {
  db.prepare(
    `UPDATE audits SET status = ?, error = ?, progress = 100, finished_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
  ).run(error === undefined ? "completed" : "failed", error ?? null, auditId);
}

/** Fails audits left behind by a worker that stopped halfway. Returns how many there were. */
export function failInterruptedAudits(db: DatabaseSync): number {
  const { changes } = db
    .prepare(
      `UPDATE audits
       SET status = 'failed', error = 'The worker stopped during this audit. Start it again.',
           finished_at = CURRENT_TIMESTAMP
       WHERE status = 'running'`,
    )
    .run();
  return Number(changes);
}

export function getAudit(db: DatabaseSync, id: string): Audit | undefined {
  return db
    .prepare(
      `SELECT audits.id, sites.url, status, progress, error,
              audits.created_at AS createdAt, finished_at AS finishedAt
       FROM audits JOIN sites ON sites.id = site_id
       WHERE audits.id = ?`,
    )
    .get(id) as Audit | undefined;
}

export function getReport(db: DatabaseSync, id: string): Report | undefined {
  const audit = getAudit(db, id);
  if (!audit) return undefined;

  const checks = db
    .prepare("SELECT id, type, status, score, error FROM checks WHERE audit_id = ? ORDER BY id")
    .all(id) as unknown as (Omit<ReportCheck, "issues"> & { id: number })[];
  const selectIssues = db.prepare(
    `SELECT title, severity, element, how_to_fix AS howToFix
     FROM issues WHERE check_id = ? ORDER BY priority`,
  );
  return {
    ...audit,
    checks: checks.map(({ id: checkId, ...check }) => ({
      ...check,
      issues: selectIssues.all(checkId) as unknown as ReportIssue[],
    })),
  };
}

// Saves everything `work` writes, or nothing if it throws.
function inTransaction(db: DatabaseSync, work: () => void): void {
  db.exec("BEGIN IMMEDIATE");
  try {
    work();
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
