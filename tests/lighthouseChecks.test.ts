import { expect, test } from "vitest";
import { accessibilitySeverity } from "../src/checks/accessibility.js";
import { toCheckResult } from "../src/checks/lighthouse.js";
import { seoSeverity } from "../src/checks/seo.js";
import { report } from "./fakeReport.js";

test("accessibility severity follows axe's impact, which Lighthouse gives as weights", () => {
  const audits = {
    critical: { group: "a11y", weight: 10, score: 0 },
    serious: { group: "a11y", weight: 7, score: 0 },
    moderate: { group: "a11y", weight: 3, score: 0 },
    minor: { group: "a11y", weight: 1, score: 0 },
  };
  const result = toCheckResult(
    report(audits, 0.5, "accessibility"),
    "accessibility",
    accessibilitySeverity,
  );
  expect(result.type).toBe("accessibility");
  expect(result.issues.map((issue) => issue.severity)).toEqual([
    "critical",
    "high",
    "medium",
    "low",
  ]);
});

test("a page that search engines may not list is critical, other SEO issues are medium", () => {
  const audits = {
    "meta-description": { group: "seo-content", weight: 1, score: 0 },
    "is-crawlable": { group: "seo-crawl", weight: 4.04, score: 0 },
  };
  const { issues } = toCheckResult(report(audits, 0.5, "seo"), "seo", seoSeverity);
  expect(issues.map((issue) => [issue.title, issue.severity])).toEqual([
    ["is-crawlable", "critical"],
    ["meta-description", "medium"],
  ]);
});
