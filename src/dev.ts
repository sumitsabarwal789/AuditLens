// Like web.ts, but shows changes to the page at once. For working on AuditLens. Run with: npm run dev
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { createServer as createViteServer } from "vite";
import { runWorker } from "./core/runWorker.js";
import { openDatabase } from "./db/client.js";
import { createWebServer } from "./web/server.js";

const db = openDatabase();
const api = createWebServer(db);
await once(api.listen(0, "127.0.0.1"), "listening");

const proxy = {
  target: `http://127.0.0.1:${(api.address() as AddressInfo).port}`,
  changeOrigin: false, // the server refuses requests whose host and origin differ
};
const vite = await createViteServer({
  configFile: fileURLToPath(new URL("./web/client/vite.config.ts", import.meta.url)),
  server: { proxy: { "/api/": proxy } }, // the last slash keeps the page's own api.ts out of it
});
await vite.listen();
vite.printUrls();

await runWorker(db);
console.error("Using the worker that is already running in another window.");
