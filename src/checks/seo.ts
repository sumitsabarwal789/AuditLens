// Tests whether search engines can understand the page, using Lighthouse.
import { type GetSeverity, runLighthouse, toCheckResult } from "./lighthouse.js";
import type { CheckResult } from "./types.js";

export async function checkSeo(url: string): Promise<CheckResult> {
  const { lhr } = await runLighthouse(url, {
    onlyCategories: ["seo"],
    throttlingMethod: "provided", // speed does not matter here, so don't slow the page down
  });
  return toCheckResult(lhr, "seo", seoSeverity);
}

// Every test weighs 1, except "is-crawlable": a page that search engines may not list is not found at all.
export const seoSeverity: GetSeverity = ({ weight }) => (weight > 1 ? "critical" : "medium");
