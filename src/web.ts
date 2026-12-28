// Starts the web page and the worker together. Run with: npm run web, which builds the page first.
// With a public address in the settings, it serves the internet instead of only this computer.
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { runWorker } from "./core/runWorker.js";
import { openDatabase } from "./db/client.js";
import { queueSamples } from "./web/samples.js";
import { createWebServer } from "./web/server.js";

const { AUDITLENS_PUBLIC_URL, AUDITLENS_WEB_PORT, PORT, RAILWAY_PUBLIC_DOMAIN } = process.env;
const publicUrl =
  AUDITLENS_PUBLIC_URL || (RAILWAY_PUBLIC_DOMAIN ? `https://${RAILWAY_PUBLIC_DOMAIN}` : undefined);
if (publicUrl && !publicUrl.startsWith("https://")) {
  throw new Error("AUDITLENS_PUBLIC_URL must start with https://, to keep logins secret");
}
const publicOrigin = publicUrl && new URL(publicUrl).origin;
const port = Number(AUDITLENS_WEB_PORT || (publicOrigin && PORT) || 4321);
const db = openDatabase();
if (publicOrigin) queueSamples(db);
const server = createWebServer(
  db,
  fileURLToPath(new URL("../dist/web", import.meta.url)),
  publicOrigin,
);

try {
  // 127.0.0.1 means that only this computer can open the page.
  await once(server.listen(port, publicOrigin ? undefined : "127.0.0.1"), "listening");
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
  console.error(`Port ${port} is in use. AuditLens may already be open at http://localhost:${port}`);
  process.exit(1);
}
console.error(`AuditLens is ready: open ${publicOrigin ?? `http://localhost:${port}`}`);

await runWorker(db);
console.error("Using the worker that is already running in another window.");
