// Reports that every visitor can open, so that the website has something to show at once.
import type { DatabaseSync } from "node:sqlite";
import { createAudit, listAudits } from "../db/queries.js";

// The W3C made the last two to teach accessibility: the same page, repaired and with mistakes.
const SAMPLES = [
  "https://example.com/",
  "https://www.w3.org/WAI/demos/bad/after/home.html",
  "https://www.w3.org/WAI/demos/bad/before/home.html",
];

/** Queues the samples, unless they were already there. Without an owner, everyone can see them. */
export function queueSamples(db: DatabaseSync): void {
  if (listAudits(db, null, 1).length > 0) return;
  for (const url of SAMPLES) createAudit(db, url);
}
