// MCP tool get_report: returns scores and issues, most important first.
import type { DatabaseSync } from "node:sqlite";
import type { McpServer } from "@modelcontextprotocol/server";
import { getReport } from "../db/queries.js";
import { auditIdInput, jsonResult, requireAudit } from "./shared.js";

export function registerGetReport(server: McpServer, db: DatabaseSync): void {
  server.registerTool(
    "get_report",
    {
      title: "Get audit report",
      description:
        "Return the results of a finished audit: a score from 0 to 100 for each check, where 100 " +
        "is best, and one list of all issues, most important first, with how to fix them.",
      inputSchema: auditIdInput,
      annotations: { readOnlyHint: true },
    },
    async ({ audit_id }) => {
      const { status } = requireAudit(db, audit_id);
      if (status === "queued" || status === "running") {
        throw new Error(`This audit is not finished (${status}). Call get_audit_status to follow it.`);
      }
      return jsonResult(getReport(db, audit_id));
    },
  );
}
