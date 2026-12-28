// Starts the web page and the worker together. Run with: npm run web, which builds the page first.
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { runWorker } from "./core/runWorker.js";
import { openDatabase } from "./db/client.js";
import { createWebServer } from "./web/server.js";

const port = Number(process.env.AUDITLENS_WEB_PORT || 4321);
const db = openDatabase();
const server = createWebServer(db, fileURLToPath(new URL("../dist/web", import.meta.url)));

try {
  // 127.0.0.1 means that only this computer can open the page.
  await once(server.listen(port, "127.0.0.1"), "listening");
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
  console.error(`Port ${port} is in use. AuditLens may already be open at http://localhost:${port}`);
  process.exit(1);
}
console.error(`AuditLens is ready: open http://localhost:${port}`);

await runWorker(db);
console.error("Using the worker that is already running in another window.");
