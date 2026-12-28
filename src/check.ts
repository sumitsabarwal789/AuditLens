// Runs one check, without MCP or the database.
// Run with: npm run check -- https://example.com links
import type { CheckType } from "./checks/types.js";
import { allChecks } from "./core/runAudit.js";

const [url, type = "performance"] = process.argv.slice(2);
if (!url || !Object.hasOwn(allChecks, type)) {
  console.error(`Usage: npm run check -- https://example.com [${Object.keys(allChecks).join("|")}]`);
  process.exitCode = 1;
} else {
  try {
    console.log(JSON.stringify(await allChecks[type as CheckType](url), null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
