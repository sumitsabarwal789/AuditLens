import type { Result } from "lighthouse";
import { expect, test } from "vitest";
import { toCheckResult } from "../src/checks/lighthouse.js";
import { checkPerformance, medianReport, performanceSeverity } from "../src/checks/performance.js";
import { report } from "./fakeReport.js";

const toResult = (report: Result) => toCheckResult(report, "performance", performanceSeverity);

test("turns the score into 0 to 100", () => {
  expect(toResult(report({}, 0.57))).toEqual({ type: "performance", score: 57, issues: [] });
});

test("reports only what needs work", () => {
  const { issues } = toResult(
    report({
      good: { group: "metrics", score: 0.9 },
      "not-applicable": { group: "insights", score: null },
      "internal-data": { group: "hidden", score: 0 },
      slow: { group: "metrics", score: 0.3 },
    }),
  );
  expect(issues.map((issue) => issue.title)).toEqual(["slow"]);
});

test("ranks poor metrics above the advice for fixing them", () => {
  const { issues } = toResult(
    report({
      "poor-main-metric": { group: "metrics", weight: 25, score: 0.49 },
      "poor-small-metric": { group: "metrics", weight: 10, score: 0.49 },
      "fair-metric": { group: "metrics", weight: 25, score: 0.5 },
      "poor-advice": { group: "insights", score: 0 },
      "fair-advice": { group: "diagnostics", score: 0.5 },
    }),
  );
  expect(issues.map((issue) => issue.severity)).toEqual([
    "critical",
    "high",
    "medium",
    "medium",
    "low",
  ]);
});

test("describes an issue in plain text with the element it is about", () => {
  const { issues } = toResult(
    report({
      "Layout shift": {
        group: "insights",
        score: 0,
        displayValue: "1 shift found",
        description: "Set a size on images. [Learn more](https://web.dev/cls).",
        details: {
          type: "list",
          items: [
            {
              type: "table",
              items: [
                { node: { type: "text", value: "Total" } },
                { node: { type: "node", selector: "main > img" } },
              ],
            },
          ],
        },
      },
    }),
  );
  expect(issues).toEqual([
    {
      title: "Layout shift (1 shift found)",
      severity: "medium",
      element: "main > img",
      howToFix: "Set a size on images. Learn more (https://web.dev/cls).",
    },
  ]);
});

test("names the file when an issue has no element", () => {
  const { issues } = toResult(
    report({
      "Unused CSS": {
        group: "diagnostics",
        score: 0.5,
        details: { type: "opportunity", items: [{ url: "https://example.com/a.css" }] },
      },
    }),
  );
  expect(issues[0]?.element).toBe("https://example.com/a.css");
});

test("fails instead of inventing a score when Lighthouse could not load the page", () => {
  const failed = report({}, null);
  failed.runtimeError = { code: "NO_FCP", message: "The page did not paint any content." };
  expect(() => toResult(failed)).toThrow(/did not paint any content/);
});

test("refuses a private address before opening Chrome", async () => {
  await expect(checkPerformance("http://127.0.0.1/")).rejects.toThrow(/private address/);
});

test("uses the middle of several runs, because scores swing", () => {
  const runs = [report({}, 1), report({}, 0.5), report({}, 0.8)];
  expect(medianReport(runs).categories.performance?.score).toBe(0.8);
});
