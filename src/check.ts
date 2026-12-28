// Runs the performance check once, without MCP or the database.
// Run with: npm run check -- https://example.com
import { checkPerformance } from "./checks/performance.js";

const url = process.argv[2];
if (!url) {
  console.error("Usage: npm run check -- https://example.com");
  process.exitCode = 1;
} else {
  try {
    console.log(JSON.stringify(await checkPerformance(url), null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
