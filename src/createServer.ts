// Builds the MCP server and its tools. A tool that throws sends its message to the AI app as an error.
import type { DatabaseSync } from "node:sqlite";
import { McpServer } from "@modelcontextprotocol/server";
import { registerCompareAudits } from "./tools/compareAudits.js";
import { registerGetAuditStatus } from "./tools/getAuditStatus.js";
import { registerGetReport } from "./tools/getReport.js";
import { registerStartAudit } from "./tools/startAudit.js";

export function createServer(db: DatabaseSync): McpServer {
  const server = new McpServer({ name: "auditlens", version: "0.1.0" });
  registerStartAudit(server, db);
  registerGetAuditStatus(server, db);
  registerGetReport(server, db);
  registerCompareAudits(server, db);
  return server;
}
