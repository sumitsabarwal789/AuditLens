// Tests how fast the page loads, using Lighthouse.
import { launch } from "chrome-launcher";
import lighthouse, { type Result } from "lighthouse";
import { assertPublicUrl, assertSafeUrl } from "../core/urlSafety.js";
import type { CheckResult, Issue, Severity } from "./types.js";

// Lighthouse's own limits: 0.9 and up is good, below 0.5 is poor.
const GOOD = 0.9;
const POOR = 0.5;

// Metrics worth this much of the score or more are the main ones (LCP, TBT and CLS).
const MAIN_METRIC_WEIGHT = 25;

const severityOrder: Severity[] = ["critical", "high", "medium", "low"];

export async function checkPerformance(url: string): Promise<CheckResult> {
  const safeUrl = await assertSafeUrl(url);
  const report = await runLighthouse(safeUrl);
  // A script on the page can redirect too, which only Chrome sees.
  if (report.mainDocumentUrl) await assertPublicUrl(report.mainDocumentUrl);
  return toCheckResult(report);
}

async function runLighthouse(url: string): Promise<Result> {
  const chrome = await launch({ chromeFlags: ["--headless=new"] });
  try {
    const run = await lighthouse(url, {
      port: chrome.port,
      onlyCategories: ["performance"],
      logLevel: "error",
    });
    if (!run) throw new Error("Lighthouse returned no report");
    return run.lhr;
  } finally {
    chrome.kill();
  }
}

/** Turns a Lighthouse report into a check result, worst issues first. */
export function toCheckResult(report: Result): CheckResult {
  if (report.runtimeError) throw new Error(`Lighthouse failed: ${report.runtimeError.message}`);
  const category = report.categories.performance;
  if (!category || category.score === null) throw new Error("Lighthouse gave no performance score");

  const issues: Issue[] = [];
  for (const { id, group, weight } of category.auditRefs) {
    const audit = report.audits[id];
    // "hidden" audits are Lighthouse's internal data. A null score means it does not apply.
    if (!audit || group === "hidden" || audit.score === null || audit.score >= GOOD) continue;

    issues.push({
      title: audit.displayValue ? `${audit.title} (${audit.displayValue})` : audit.title,
      severity: getSeverity(audit.score, group === "metrics", weight),
      element: findFirst(audit.details, "selector") ?? findFirst(audit.details, "url"),
      howToFix: audit.description.replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)").trim(),
    });
  }
  issues.sort((a, b) => severityOrder.indexOf(a.severity) - severityOrder.indexOf(b.severity));

  return { type: "performance", score: Math.round(category.score * 100), issues };
}

// Metrics are what visitors feel. The rest is advice on how to improve them, so it ranks lower.
function getSeverity(score: number, isMetric: boolean, weight: number): Severity {
  const isPoor = score < POOR;
  if (!isMetric) return isPoor ? "medium" : "low";
  if (!isPoor) return "medium";
  return weight >= MAIN_METRIC_WEIGHT ? "critical" : "high";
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
