// The data that the server sends to the page. Both sides use these types, so they cannot disagree.
import type { Comparison } from "../core/compareReports.js";
import type { AuditWithScores, Report } from "../db/queries.js";

/** Who is logged in. */
export interface Me {
  user: { email: string } | null;
  /** Whether audits also work without an account. */
  allowsGuests: boolean;
}

/** An audit in the list of earlier audits. */
export type AuditSummary = AuditWithScores;

/** One audit, with what changed since the page's previous audit, if there was one. */
export type AuditDetails = Report & { comparison: Comparison | null };
