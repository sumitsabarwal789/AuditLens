// MCP tool start_audit: saves a queued audit and returns its ID at once.
import type { DatabaseSync } from "node:sqlite";
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import { assertPublicUrl } from "../core/urlSafety.js";
import { createAudit } from "../db/queries.js";
import { jsonResult } from "./shared.js";

export function registerStartAudit(server: McpServer, db: DatabaseSync): void {
  server.registerTool(
    "start_audit",
    {
      title: "Start an audit",
      description:
        "Queue an audit of one public web page and return its audit ID at once. " +
        "It tests loading speed, accessibility, SEO and broken links. The audit runs in the " +
        "background and usually takes one to two minutes: follow it with get_audit_status, then read the results with get_report.",
      inputSchema: z.object({
        url: z.string().describe("Full address of the page, such as https://example.com/pricing"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async ({ url }) => {
      // The worker checks this again, but here the AI app hears about a bad address right away.
      await assertPublicUrl(url);
      return jsonResult({
        audit_id: createAudit(db, url),
        status: "queued",
        next_step: "Call get_audit_status in about a minute.",
      });
    },
  );
}
