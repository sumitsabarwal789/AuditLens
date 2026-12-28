// Runs queued audits, without the web page.
import { runWorker } from "./core/runWorker.js";
import { openDatabase } from "./db/client.js";

await runWorker(openDatabase());
console.error("Another worker is already running, so this one is not needed.");
