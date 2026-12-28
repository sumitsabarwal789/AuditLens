// What every check returns, whichever tool it uses.
export type CheckType = "performance" | "accessibility" | "seo" | "links";
export type Severity = "critical" | "high" | "medium" | "low";

export interface Issue {
  title: string;
  severity: Severity;
  element?: string;
  howToFix?: string;
}

export interface CheckResult {
  type: CheckType;
  /** 0 to 100, where 100 is best. */
  score: number;
  issues: Issue[];
}

/** How one check of an audit ended. */
export type CheckOutcome =
  | { type: CheckType; status: "completed"; result: CheckResult }
  | { type: CheckType; status: "failed"; error: string };
