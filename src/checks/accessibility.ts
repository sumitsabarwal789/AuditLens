// Tests whether people with disabilities can use the page, using axe, which is built into Lighthouse.
import { type GetSeverity, runLighthouse, toCheckResult } from "./lighthouse.js";
import type { CheckResult } from "./types.js";

export async function checkAccessibility(url: string): Promise<CheckResult> {
  const { lhr } = await runLighthouse(url, {
    onlyCategories: ["accessibility"],
    throttlingMethod: "provided", // speed does not matter here, so don't slow the page down
  });
  return toCheckResult(lhr, "accessibility", accessibilitySeverity);
}

// Lighthouse weighs each test by axe's impact: critical 10, serious 7, moderate 3, minor 1.
export const accessibilitySeverity: GetSeverity = ({ weight }) => {
  if (weight >= 10) return "critical";
  if (weight >= 7) return "high";
  return weight >= 3 ? "medium" : "low";
};
