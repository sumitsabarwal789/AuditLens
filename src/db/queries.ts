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
  check: CheckType;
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
}

export interface Report extends Audit {
  checks: ReportCheck[];
  /** The issues of all checks, most important first. */
  issues: ReportIssue[];
}

const selectAudit = `
  SELECT audits.id, sites.url, status, progress, error,
         audits.created_at AS createdAt, finished_at AS finishedAt
  FROM audits JOIN sites ON sites.id = site_id`;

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
    // Checks return their worst issue first. savePriorities ranks all checks together at the end.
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

export function getIssuesToRank(
  db: DatabaseSync,
  auditId: string,
): { id: number; severity: Severity; checkScore: number }[] {
  return db
    .prepare(
      `SELECT issues.id, severity, score AS checkScore
       FROM issues JOIN checks ON checks.id = check_id
       WHERE audit_id = ? ORDER BY issues.id`,
    )
    .all(auditId) as unknown as { id: number; severity: Severity; checkScore: number }[];
}

/** Saves the order of the issues, given their IDs with the most important first. */
export function savePriorities(db: DatabaseSync, issueIds: number[]): void {
  const update = db.prepare("UPDATE issues SET priority = ? WHERE id = ?");
  inTransaction(db, () => {
    issueIds.forEach((id, index) => update.run(index + 1, id));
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
  return db.prepare(`${selectAudit} WHERE audits.id = ?`).get(id) as Audit | undefined;
}

export function getReport(db: DatabaseSync, id: string): Report | undefined {
  const audit = getAudit(db, id);
  if (!audit) return undefined;

  const checks = db
    .prepare("SELECT type, status, score, error FROM checks WHERE audit_id = ? ORDER BY id")
    .all(id) as unknown as ReportCheck[];
  const issues = db
    .prepare(
      `SELECT type AS "check", title, severity, element, how_to_fix AS howToFix
       FROM issues JOIN checks ON checks.id = check_id
       WHERE audit_id = ? ORDER BY priority, issues.id`,
    )
    .all(id) as unknown as ReportIssue[];
  return { ...audit, checks, issues };
}

export type AuditWithScores = Audit & { scores: Partial<Record<CheckType, number>> };

/** Lists the latest audits with the score of each check that has one, newest first. */
export function listAudits(db: DatabaseSync, limit = 30): AuditWithScores[] {
  const audits = db
    .prepare(`${selectAudit} ORDER BY audits.rowid DESC LIMIT ?`)
    .all(limit) as unknown as Audit[];
  const selectScores = db.prepare(
    "SELECT type, score FROM checks WHERE audit_id = ? AND score IS NOT NULL",
  );
  return audits.map((audit) => ({
    ...audit,
    scores: Object.fromEntries(selectScores.all(audit.id).map(({ type, score }) => [type, score])),
  }));
}

/** Finds the last completed audit of the same page from before this one. */
export function getPreviousAuditId(db: DatabaseSync, id: string): string | undefined {
  const row = db
    .prepare(
      `SELECT older.id FROM audits AS older
       JOIN audits AS current ON current.site_id = older.site_id AND older.rowid < current.rowid
       WHERE current.id = ? AND older.status = 'completed'
       ORDER BY older.rowid DESC LIMIT 1`,
    )
    .get(id);
  return row && String(row.id);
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
