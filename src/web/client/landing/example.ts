// The report on the landing page: the real results of auditing example.com on 29 December 2026.
import type { AuditDetails } from "../../apiTypes.js";

export const example: Pick<AuditDetails, "status" | "checks" | "comparison" | "issues"> = {
  status: "completed",
  comparison: null,
  checks: [
    { type: "performance", status: "completed", score: 100, error: null },
    { type: "accessibility", status: "completed", score: 96, error: null },
    { type: "seo", status: "completed", score: 80, error: null },
    { type: "links", status: "completed", score: 100, error: null },
  ],
  issues: [
    {
      check: "seo",
      title: "Document does not have a meta description",
      severity: "medium",
      element: null,
      howToFix:
        "Meta descriptions may be included in search results to concisely summarize page content. Learn more about the meta description (https://developer.chrome.com/docs/lighthouse/seo/meta-description/).",
    },
    {
      check: "seo",
      title: "Links do not have descriptive text (1 link found)",
      severity: "medium",
      element: null,
      howToFix:
        "Descriptive link text helps search engines understand your content. Learn how to make links more accessible (https://developer.chrome.com/docs/lighthouse/seo/link-text/).",
    },
    {
      check: "accessibility",
      title: "Document does not have a main landmark.",
      severity: "medium",
      element: "html",
      howToFix:
        "One main landmark helps screen reader users navigate a web page. Learn more about landmarks (https://dequeuniversity.com/rules/axe/4.14/landmark-one-main).",
    },
    {
      check: "performance",
      title: "Use efficient cache lifetimes (Est savings of 1 KiB)",
      severity: "medium",
      element: "https://example.com/s.js",
      howToFix:
        "A long cache lifetime can speed up repeat visits to your page. Learn more about caching (https://developer.chrome.com/docs/performance/insights/cache).",
    },
    {
      check: "performance",
      title: "Network dependency tree",
      severity: "medium",
      element: "https://example.com/",
      howToFix:
        "Avoid chaining critical requests (https://developer.chrome.com/docs/performance/insights/network-dependency-tree) by reducing the length of chains, reducing the download size of resources, or deferring the download of unnecessary resources to improve page load",
    },
  ],
};
