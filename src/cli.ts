// Queues an audit or prints its report, without MCP.
// Run with: npm run queue -- https://example.com   or: npm run report -- <audit ID>
import { openDatabase } from "./db/client.js";
import { createAudit, getReport } from "./db/queries.js";

const [command, value] = process.argv.slice(2);

function run(): string {
  if (command === "queue" && value) return createAudit(openDatabase(), value);
  if (command === "report" && value) {
    const report = getReport(openDatabase(), value);
    if (!report) throw new Error(`No audit with ID ${value}`);
    return JSON.stringify(report, null, 2);
  }
  throw new Error("Usage: npm run queue -- https://example.com, or npm run report -- <audit ID>");
}

try {
  console.log(run());
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
