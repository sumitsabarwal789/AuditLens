// MCP tool compare_audits: shows what changed between two audits.
import type { DatabaseSync } from "node:sqlite";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import { compareReports } from "../core/compareReports.js";
import { getPreviousAuditId, getReport, type Report } from "../db/queries.js";
import { jsonResult, requireAudit } from "./shared.js";

export function registerCompareAudits(server: McpServer, db: DatabaseSync): void {
  server.registerTool(
    "compare_audits",
    {
      title: "Compare two audits",
      description:
        "Show what changed on a page between two completed audits: the scores, and which issues " +
        "were fixed, are new or remain. Performance scores vary a few points between audits even " +
        "when nothing changed.",
      inputSchema: z.object({
        audit_id: z.string().describe("The newer audit"),
        previous_audit_id: z
          .string()
          .optional()
          .describe("The older audit. Leave out to use the page's previous completed audit."),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ audit_id, previous_audit_id }) => {
      const after = requireCompletedReport(db, audit_id);
      const previousId = previous_audit_id ?? getPreviousAuditId(db, audit_id);
      if (!previousId) throw new Error(`There is no earlier completed audit of ${after.url}`);
      const before = requireCompletedReport(db, previousId);
      if (before.url !== after.url) {
        throw new Error(`These audits are of different pages: ${before.url} and ${after.url}`);
      }

      const { notCompared, ...changes } = compareReports(before, after);
      return jsonResult({
        url: after.url,
        before: { audit_id: before.id, created_at: before.createdAt },
        after: { audit_id: after.id, created_at: after.createdAt },
        ...changes,
        not_compared: notCompared,
      });
    },
  );
}

function requireCompletedReport(db: DatabaseSync, id: string): Report {
  const { status } = requireAudit(db, id);
  const report = getReport(db, id);
  if (status !== "completed" || !report) {
    throw new Error(`Audit ${id} is ${status}. Only completed audits can be compared.`);
  }
  return report;
}
