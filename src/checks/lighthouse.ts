// Opens a page in Lighthouse and turns its report into a check result. Several checks share this.
import lighthouse, { type Flags, type Result, type RunnerResult } from "lighthouse";
import { assertPublicUrl, assertSafeUrl } from "../core/urlSafety.js";
import { launchChrome } from "./chrome.js";
import { type CheckResult, type CheckType, type Issue, type Severity, severities } from "./types.js";

// Lighthouse's own limit: 0.9 and up is good.
const GOOD = 0.9;

// Lighthouse normally stops by itself. A page that keeps it busy must not stop all other audits.
const TIMEOUT_MS = 3 * 60_000;

export type GetSeverity = (audit: {
  score: number;
  weight: number;
  group: string | undefined;
}) => Severity;

export async function runLighthouse(url: string, flags: Flags): Promise<RunnerResult> {
  const safeUrl = await assertSafeUrl(url);
  const chrome = await launchChrome();
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("The page took too long to test")), TIMEOUT_MS);
  });
  try {
    const run = await Promise.race([
      lighthouse(safeUrl, { port: chrome.port, logLevel: "error", ...flags }),
      timeout,
    ]);
    if (!run) throw new Error("Lighthouse returned no report");
    if (run.lhr.runtimeError) throw lighthouseError(run.lhr.runtimeError.message);
    // A script on the page can redirect too, which only Chrome sees.
    if (run.lhr.mainDocumentUrl) await assertPublicUrl(run.lhr.mainDocumentUrl);
    return run;
  } finally {
    clearTimeout(timer);
    chrome.close();
  }
}

/** Turns the Lighthouse category with the same name as the check into a result, worst issues first. */
export function toCheckResult(
  report: Result,
  type: CheckType,
  getSeverity: GetSeverity,
): CheckResult {
  if (report.runtimeError) throw lighthouseError(report.runtimeError.message);
  const category = report.categories[type];
  if (!category || category.score === null) throw new Error(`Lighthouse gave no ${type} score`);

  const issues: Issue[] = [];
  for (const { id, group, weight } of category.auditRefs) {
    const audit = report.audits[id];
    // "hidden" audits are Lighthouse's internal data. A null score means it does not apply.
    if (!audit || group === "hidden" || audit.score === null || audit.score >= GOOD) continue;

    issues.push({
      title: audit.displayValue ? `${audit.title} (${audit.displayValue})` : audit.title,
      severity: getSeverity({ score: audit.score, weight, group }),
      element: findFirst(audit.details, "selector") ?? findFirst(audit.details, "url"),
      howToFix: audit.description.replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)").trim(),
    });
  }
  issues.sort((a, b) => severities.indexOf(a.severity) - severities.indexOf(b.severity));

  return { type, score: Math.round(category.score * 100), issues };
}

function lighthouseError(message: string): Error {
  return new Error(`Lighthouse failed: ${message}`);
}

// Each audit nests its details differently, so search for the first text saved under `key`.
function findFirst(value: unknown, key: string): string | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const found = (value as Record<string, unknown>)[key];
  if (typeof found === "string" && found) return found;
  for (const child of Object.values(value)) {
    const nested = findFirst(child, key);
    if (nested) return nested;
  }
  return undefined;
}
