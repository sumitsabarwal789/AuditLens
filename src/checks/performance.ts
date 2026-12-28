// Tests how fast the page loads, using Lighthouse.
import type { Result } from "lighthouse";
import { type GetSeverity, runLighthouse, toCheckResult } from "./lighthouse.js";
import type { CheckResult } from "./types.js";

const RUNS = 3;

// Lighthouse's own limit: below 0.5 is poor.
const POOR = 0.5;

// Metrics worth this much of the score or more are the main ones (LCP, TBT and CLS).
const MAIN_METRIC_WEIGHT = 25;

export async function checkPerformance(url: string): Promise<CheckResult> {
  const reports: Result[] = [];
  // One at a time, because parallel runs slow each other down.
  for (let i = 0; i < RUNS; i++) {
    reports.push((await runLighthouse(url, { onlyCategories: ["performance"] })).lhr);
  }
  return toCheckResult(medianReport(reports), "performance", performanceSeverity);
}

/** Picks the report with the middle score, because one run can be unusually fast or slow. */
export function medianReport(reports: Result[]): Result {
  const score = (report: Result) => report.categories.performance?.score ?? 0;
  const median = reports.toSorted((a, b) => score(a) - score(b))[Math.floor(reports.length / 2)];
  if (!median) throw new Error("There are no Lighthouse reports to choose from");
  return median;
}

// Metrics are what visitors feel. The rest is advice on how to improve them, so it ranks lower.
export const performanceSeverity: GetSeverity = ({ score, weight, group }) => {
  const isPoor = score < POOR;
  if (group !== "metrics") return isPoor ? "medium" : "low";
  if (!isPoor) return "medium";
  return weight >= MAIN_METRIC_WEIGHT ? "critical" : "high";
};
