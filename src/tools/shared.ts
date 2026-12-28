// Small helpers that every tool uses.
import type { DatabaseSync } from "node:sqlite";
import * as z from "zod";
import { type Audit, getAudit } from "../db/queries.js";

export const auditIdInput = z.object({
  audit_id: z.string().describe("The ID that start_audit returned"),
});

export function jsonResult(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

export function requireAudit(db: DatabaseSync, id: string): Audit {
  const audit = getAudit(db, id);
  if (!audit) throw new Error(`No audit with ID ${id}`);
  return audit;
}
