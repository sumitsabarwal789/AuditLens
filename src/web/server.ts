// Serves the web page and the data it shows. Meant for this computer only: there is no login.
import { readFileSync } from "node:fs";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { DatabaseSync } from "node:sqlite";
import { compareReports } from "../core/compareReports.js";
import { assertPublicUrl } from "../core/urlSafety.js";
import { createAudit, getPreviousAuditId, getReport, listAudits } from "../db/queries.js";

const MAX_BODY_BYTES = 10_000;
const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

// Only these files can be opened, whatever path is asked for.
const files = new Map([
  ["/", readPageFile("index.html", "text/html")],
  ["/app.js", readPageFile("app.js", "text/javascript")],
  ["/style.css", readPageFile("style.css", "text/css")],
]);

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function createWebServer(db: DatabaseSync): Server {
  return createServer(async (req, res) => {
    // Reports contain text from the audited sites, so the page may only run its own script.
    res.setHeader(
      "content-security-policy",
      "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; " +
        "img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    );
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("cache-control", "no-store");
    try {
      await handle(db, req, res);
    } catch (error) {
      const isExpected = error instanceof HttpError;
      if (!isExpected) console.error(error);
      const message = isExpected ? error.message : "Something went wrong in AuditLens.";
      sendJson(res, isExpected ? error.status : 500, { error: message });
    }
  });
}

async function handle(db: DatabaseSync, req: IncomingMessage, res: ServerResponse): Promise<void> {
  assertFromThisComputer(req);
  const path = (req.url ?? "/").split("?")[0] ?? "/";

  if (req.method === "POST" && path === "/api/audits") {
    return sendJson(res, 201, { id: await startAudit(db, req) });
  }
  if (req.method !== "GET") throw new HttpError(405, "Method not allowed");

  const file = files.get(path);
  if (file) {
    res.setHeader("content-type", `${file.type}; charset=utf-8`).end(file.content);
    return;
  }
  if (path === "/api/audits") return sendJson(res, 200, listAudits(db));

  const id = /^\/api\/audits\/([\w-]+)$/.exec(path)?.[1];
  const report = id && getReport(db, id);
  if (!report) throw new HttpError(404, "Not found");
  const previousId = report.status === "completed" && getPreviousAuditId(db, report.id);
  const previous = previousId ? getReport(db, previousId) : undefined;
  sendJson(res, 200, { ...report, comparison: previous ? compareReports(previous, report) : null });
}

// Another website could try to use this server through the visitor's browser. It would show up
// here with its own name as the host or the origin.
function assertFromThisComputer({ headers }: IncomingMessage): void {
  const host = headers.host ?? "";
  if (!LOCAL_HOSTS.includes(host.replace(/:\d+$/, ""))) throw new HttpError(403, "Unknown host");
  if (headers.origin !== undefined && headers.origin !== `http://${host}`) {
    throw new HttpError(403, "Other websites cannot use AuditLens");
  }
}

async function startAudit(db: DatabaseSync, req: IncomingMessage): Promise<string> {
  // Browsers let other websites send plain text without asking first, but not JSON.
  if (!req.headers["content-type"]?.startsWith("application/json")) {
    throw new HttpError(415, "Send JSON");
  }
  const input = (await readUrl(req)).trim();
  if (!input) throw new HttpError(400, "Enter the address of a page.");
  // People often leave out https://
  const url = /^[a-z][a-z\d+.-]*:\/\//i.test(input) ? input : `https://${input}`;
  try {
    await assertPublicUrl(url);
  } catch (error) {
    throw new HttpError(400, error instanceof Error ? error.message : String(error));
  }
  return createAudit(db, url);
}

async function readUrl(req: IncomingMessage): Promise<string> {
  let body = "";
  for await (const part of req.setEncoding("utf8")) {
    body += part;
    if (body.length > MAX_BODY_BYTES) throw new HttpError(413, "This address is too long.");
  }
  try {
    const { url } = JSON.parse(body);
    if (typeof url === "string") return url;
  } catch {
    // Answered below, like any other unusable body.
  }
  throw new HttpError(400, "Send the address as JSON.");
}

function sendJson(res: ServerResponse, status: number, value: unknown): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8").end(JSON.stringify(value));
}

function readPageFile(name: string, type: string) {
  return { type, content: readFileSync(new URL(`./public/${name}`, import.meta.url)) };
}
