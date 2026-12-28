// Finds what changed between two audits.
import type { CheckType } from "../checks/types.js";
import type { Report, ReportIssue } from "../db/queries.js";

export interface Comparison {
  scores: { check: CheckType; before: number; after: number; change: number }[];
  fixed: ReportIssue[];
  new: ReportIssue[];
  remaining: ReportIssue[];
  /** Checks without a score in both audits, so nothing can be said about their issues. */
  notCompared: CheckType[];
}

export function compareReports(before: Report, after: Report): Comparison {
  const oldScores = getScores(before);
  const newScores = getScores(after);
  const scores: Comparison["scores"] = [];
  const notCompared: CheckType[] = [];
  for (const check of new Set([...before.checks, ...after.checks].map(({ type }) => type))) {
    const oldScore = oldScores.get(check);
    const newScore = newScores.get(check);
    if (oldScore === undefined || newScore === undefined) notCompared.push(check);
    else scores.push({ check, before: oldScore, after: newScore, change: newScore - oldScore });
  }

  const isCompared = (issue: ReportIssue) => !notCompared.includes(issue.check);
  const oldIssues = before.issues.filter(isCompared);
  const newIssues = after.issues.filter(isCompared);
  const oldKeys = new Set(oldIssues.map(getKey));
  const newKeys = new Set(newIssues.map(getKey));
  return {
    scores,
    fixed: oldIssues.filter((issue) => !newKeys.has(getKey(issue))),
    new: newIssues.filter((issue) => !oldKeys.has(getKey(issue))),
    remaining: newIssues.filter((issue) => oldKeys.has(getKey(issue))),
    notCompared,
  };
}

function getScores(report: Report): Map<CheckType, number> {
  return new Map(
    report.checks.flatMap(({ type, score }) => (score === null ? [] : [[type, score] as const])),
  );
}

// Titles can end in a measurement, such as "(Est savings of 15 KiB)", that differs in every audit.
// Broken links all have the same title, so their address tells them apart.
function getKey({ check, title, element }: ReportIssue): string {
  return JSON.stringify([
    check,
    title.replace(/ \([^()]*\)$/, ""),
    check === "links" ? element : null,
  ]);
}
