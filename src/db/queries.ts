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

export interface User {
  id: number;
  email: string;
  /** A visitor without an account. The email is then only a placeholder. */
  isGuest: boolean;
}

// Real addresses have an @, so nobody can sign up or log in as a guest.
const GUEST = "guest:";
const toUser = (row: Record<string, unknown>): User => ({
  id: Number(row.id),
  email: String(row.email),
  isGuest: String(row.email).startsWith(GUEST),
});

const selectAudit = `
  SELECT audits.id, sites.url, status, progress, error,
         audits.created_at AS createdAt, finished_at AS finishedAt
  FROM audits JOIN sites ON sites.id = site_id`;

/** Puts a page in the queue and returns the audit's ID. Without an owner, everyone with an account can see it. */
export function createAudit(
  db: DatabaseSync,
  url: string,
  ownerId: number | null = null,
): string {
  if (!URL.canParse(url)) throw new Error(`Not a valid URL: ${url}`);
  const pageUrl = new URL(url).href;
  const id = randomUUID();
  inTransaction(db, () => {
    db.prepare("INSERT INTO sites (url) VALUES (?) ON CONFLICT (url) DO NOTHING").run(pageUrl);
    db.prepare(
      "INSERT INTO audits (id, site_id, owner_id) SELECT ?, id, ? FROM sites WHERE url = ?",
    ).run(id, ownerId, pageUrl);
  });
  return id;
}

/** Counts this person's audits that are waiting or running. */
export function countUnfinishedAudits(db: DatabaseSync, userId: number): number {
  const sql = `SELECT count(*) AS count FROM audits
               WHERE owner_id = ? AND status IN ('queued', 'running')`;
  return Number(db.prepare(sql).get(userId)?.count);
}

/** Counts everyone's audits that are waiting or running. */
export function countQueue(db: DatabaseSync): number {
  const sql = "SELECT count(*) AS count FROM audits WHERE status IN ('queued', 'running')";
  return Number(db.prepare(sql).get()?.count);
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

/**
 * Whether this person may see the audit: their own, or one that was started without an account.
 * Without a person, only the second kind.
 */
export function canSeeAudit(db: DatabaseSync, id: string, userId: number | null): boolean {
  const sql = "SELECT 1 FROM audits WHERE id = ? AND (owner_id IS NULL OR owner_id = ?)";
  return db.prepare(sql).get(id, userId) !== undefined;
}

/**
 * Lists the latest audits that this person may see, newest first, with the score of each check
 * that has one. Without a person, only those that were started without an account.
 */
export function listAudits(
  db: DatabaseSync,
  userId: number | null = null,
  limit = 30,
): AuditWithScores[] {
  const audits = db
    .prepare(`${selectAudit}
       WHERE owner_id IS NULL OR owner_id = ? ORDER BY audits.rowid DESC LIMIT ?`)
    .all(userId, limit) as unknown as Audit[];
  const selectScores = db.prepare(
    "SELECT type, score FROM checks WHERE audit_id = ? AND score IS NOT NULL",
  );
  return audits.map((audit) => ({
    ...audit,
    scores: Object.fromEntries(selectScores.all(audit.id).map(({ type, score }) => [type, score])),
  }));
}

/** Finds the page's last completed audit from before this one, but never someone else's. */
export function getPreviousAuditId(db: DatabaseSync, id: string): string | undefined {
  const row = db
    .prepare(
      `SELECT older.id FROM audits AS older
       JOIN audits AS current ON current.site_id = older.site_id AND older.rowid < current.rowid
       WHERE current.id = ? AND older.status = 'completed'
         AND (older.owner_id IS NULL OR older.owner_id = current.owner_id)
       ORDER BY older.rowid DESC LIMIT 1`,
    )
    .get(id);
  return row && String(row.id);
}

/** Returns undefined when the email already has an account. */
export function createUser(
  db: DatabaseSync,
  email: string,
  passwordHash: string,
): User | undefined {
  const row = db
    .prepare(
      `INSERT INTO users (email, password_hash) VALUES (?, ?)
       ON CONFLICT (email) DO NOTHING RETURNING id, email`,
    )
    .get(email, passwordHash);
  return row && toUser(row);
}

export function createGuest(db: DatabaseSync): User {
  const guest = createUser(db, GUEST + randomUUID(), "");
  if (!guest) throw new Error("Could not create a guest");
  return guest;
}

/** Gives a guest's audits to the account that they logged in to. */
export function moveAudits(db: DatabaseSync, fromUserId: number, toUserId: number): void {
  db.prepare("UPDATE audits SET owner_id = ? WHERE owner_id = ?").run(toUserId, fromUserId);
}

/** Deletes guests who can no longer come back, with their audits. */
export function deleteOldGuests(db: DatabaseSync): void {
  db.exec("DELETE FROM sessions WHERE expires_at <= datetime('now')");
  const guests = db
    .prepare(
      `SELECT id FROM users WHERE email LIKE '${GUEST}%'
         AND id NOT IN (SELECT user_id FROM sessions)
         AND id NOT IN (SELECT owner_id FROM audits
                        WHERE owner_id IS NOT NULL AND status IN ('queued', 'running'))`,
    )
    .all();
  const audits = "SELECT id FROM audits WHERE owner_id = ?";
  const deletions = [
    `DELETE FROM issues WHERE check_id IN (SELECT id FROM checks WHERE audit_id IN (${audits}))`,
    `DELETE FROM checks WHERE audit_id IN (${audits})`,
    "DELETE FROM audits WHERE owner_id = ?",
    "DELETE FROM users WHERE id = ?",
  ].map((sql) => db.prepare(sql));
  inTransaction(db, () => {
    for (const { id } of guests) for (const deletion of deletions) deletion.run(Number(id));
  });
}

export function getUserByEmail(
  db: DatabaseSync,
  email: string,
): (User & { passwordHash: string }) | undefined {
  if (email.startsWith(GUEST)) return undefined;
  const row = db
    .prepare("SELECT id, email, password_hash AS passwordHash FROM users WHERE email = ?")
    .get(email);
  return row && { ...toUser(row), passwordHash: String(row.passwordHash) };
}

export function createSession(
  db: DatabaseSync,
  userId: number,
  tokenHash: string,
  days: number,
): void {
  db.exec("DELETE FROM sessions WHERE expires_at <= datetime('now')");
  db.prepare(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, datetime('now', ?))",
  ).run(tokenHash, userId, `+${days} days`);
}

export function getSessionUser(db: DatabaseSync, tokenHash: string): User | undefined {
  const row = db
    .prepare(
      `SELECT users.id, email FROM sessions JOIN users ON users.id = user_id
       WHERE token_hash = ? AND expires_at > datetime('now')`,
    )
    .get(tokenHash);
  return row && toUser(row);
}

export function deleteSession(db: DatabaseSync, tokenHash: string): void {
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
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
