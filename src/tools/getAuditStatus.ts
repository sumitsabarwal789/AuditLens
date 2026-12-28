// MCP tool get_audit_status: says how far an audit has got.
import type { DatabaseSync } from "node:sqlite";
import type { McpServer } from "@modelcontextprotocol/server";
import type { Audit } from "../db/queries.js";
import { auditIdInput, jsonResult, requireAudit } from "./shared.js";

const nextSteps: Record<Audit["status"], string> = {
  queued:
    "Waiting for the worker. If this does not change within a minute, ask the user to check " +
    "that the AuditLens worker is running (npm run web or npm run worker).",
  running: "Check again in about 20 seconds.",
  completed: "Call get_report to read the results.",
  failed: "Read the error, or call get_report for details.",
};

export function registerGetAuditStatus(server: McpServer, db: DatabaseSync): void {
  server.registerTool(
    "get_audit_status",
    {
      title: "Get audit status",
      description: "Say whether an audit is queued, running, completed or failed, and how far it is.",
      inputSchema: auditIdInput,
      annotations: { readOnlyHint: true },
    },
    async ({ audit_id }) => {
      const { url, status, progress, error } = requireAudit(db, audit_id);
      return jsonResult({ audit_id, url, status, progress, error, next_step: nextSteps[status] });
    },
  );
}
