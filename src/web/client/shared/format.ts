// Names and small text helpers that several parts of the page use.
import type { CheckType } from "../../../checks/types.js";
import type { AuditSummary } from "../../apiTypes.js";

/** In the order in which an audit runs them. */
export const checkTypes: CheckType[] = ["performance", "accessibility", "seo", "links"];

export const checkNames: Record<CheckType, string> = {
  performance: "Speed",
  accessibility: "Accessibility",
  seo: "SEO",
  links: "Links",
};

export function isWaiting({ status }: Pick<AuditSummary, "status">): boolean {
  return status === "queued" || status === "running";
}

export function shortUrl(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

/** The database saves times in UTC, as "2026-12-28 18:53:41". */
function parseDate(value: string): Date {
  return new Date(`${value.replace(" ", "T")}Z`);
}

export function isToday(value: string): boolean {
  return parseDate(value).toDateString() === new Date().toDateString();
}

export function formatDate(value: string): string {
  return parseDate(value).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}
