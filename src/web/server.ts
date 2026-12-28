// Serves the web page and the data it shows, on this computer or on the internet.
// On this computer, audits need an account. On the internet, visitors can also run them as guests.
// People see their own, and those that were started without an account, such as by an AI app.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { DatabaseSync } from "node:sqlite";
import { compareReports } from "../core/compareReports.js";
import { assertPublicUrl } from "../core/urlSafety.js";
import {
  canSeeAudit,
  countQueue,
  countUnfinishedAudits,
  createAudit,
  getPreviousAuditId,
  getReport,
  listAudits,
  type User,
} from "../db/queries.js";
import { getUser, logIn, logOut, signUp, startAsGuest } from "./accounts.js";
import type { AuditDetails, AuditSummary, Me } from "./apiTypes.js";
import { HttpError, readJson } from "./http.js";
import { createSite, getAddress, type Site } from "./limits.js";

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];
// Audits run one at a time, so one person could keep the others waiting.
const MAX_UNFINISHED = { local: 10, public: 2 };
const MAX_QUEUE = 15; // on the internet

type PageFiles = Map<string, { type: string; content: Buffer }>;

/**
 * Without a folder with the built page, it only serves the data. Without a public origin, such as
 * https://example.com, it only answers this computer.
 */
export function createWebServer(
  db: DatabaseSync,
  pageFolder?: string,
  publicOrigin?: string,
): Server {
  const files: PageFiles = pageFolder ? readPage(pageFolder) : new Map();
  const site = createSite(publicOrigin);
  return createServer(async (req, res) => {
    // Reports contain text from the audited sites, so the page may only run its own script.
    res.setHeader(
      "content-security-policy",
      "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; " +
        "font-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    );
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("x-frame-options", "DENY"); // for browsers that do not know frame-ancestors
    res.setHeader("referrer-policy", "no-referrer");
    res.setHeader("cross-origin-opener-policy", "same-origin");
    res.setHeader("cross-origin-resource-policy", "same-origin");
    res.setHeader("permissions-policy", "camera=(), geolocation=(), microphone=(), payment=()");
    res.setHeader("cache-control", "no-store");
    if (publicOrigin) res.setHeader("strict-transport-security", "max-age=31536000");
    try {
      await handle(db, files, site, req, res);
    } catch (error) {
      const isExpected = error instanceof HttpError;
      if (!isExpected) console.error(error);
      const message = isExpected ? error.message : "Something went wrong in AuditLens.";
      sendJson(res, isExpected ? error.status : 500, { error: message });
    }
  });
}

async function handle(
  db: DatabaseSync,
  files: PageFiles,
  site: Site,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const path = (req.url ?? "/").split("?")[0] ?? "/";
  // The host asks this under a name of its own, to know whether AuditLens runs.
  if (path === "/health") return sendJson(res, 200, { ok: true });
  assertExpectedHost(site, req);
  if (path.startsWith("/api/")) {
    assertFromThisPage(req);
    if (!site.limits.requestsByAddress.add(getAddress(site, req))) {
      throw new HttpError(429, "Too many requests. Wait a minute and try again.");
    }
  }

  if (req.method === "POST") {
    switch (path) {
      case "/api/audits":
        return sendJson(res, 201, { id: await startAudit(db, site, req, res) });
      case "/api/signup":
        return sendJson(res, 201, toMe(site, await signUp(db, site, req, res)));
      case "/api/login":
        return sendJson(res, 200, toMe(site, await logIn(db, site, req, res)));
      case "/api/logout":
        await readJson(req);
        logOut(db, site, req, res);
        return sendJson(res, 200, toMe(site, undefined));
    }
  }
  if (req.method !== "GET") throw new HttpError(405, "Method not allowed");

  const file = files.get(path);
  if (file) {
    const charset = file.type.startsWith("text/") ? "; charset=utf-8" : "";
    res.setHeader("content-type", file.type + charset).end(file.content);
    return;
  }
  if (path === "/api/me") return sendJson(res, 200, toMe(site, getUser(db, site, req)));
  if (path === "/api/audits") {
    return sendJson(res, 200, listAudits(db, getViewerId(db, site, req)) satisfies AuditSummary[]);
  }

  const id = /^\/api\/audits\/([\w-]+)$/.exec(path)?.[1];
  if (!id) throw new HttpError(404, "Not found");
  const report = canSeeAudit(db, id, getViewerId(db, site, req)) && getReport(db, id);
  if (!report) throw new HttpError(404, "Not found");
  const previousId = report.status === "completed" && getPreviousAuditId(db, report.id);
  const previous = previousId ? getReport(db, previousId) : undefined;
  const comparison = previous ? compareReports(previous, report) : null;
  sendJson(res, 200, { ...report, comparison } satisfies AuditDetails);
}

/** Null is a visitor on the internet who has not run an audit yet. */
function getViewerId(db: DatabaseSync, site: Site, req: IncomingMessage): number | null {
  const user = getUser(db, site, req);
  if (!user && !site.publicOrigin) throw new HttpError(401, "Log in to use AuditLens.");
  return user?.id ?? null;
}

function toMe({ publicOrigin }: Site, user: User | undefined): Me {
  return {
    user: user && !user.isGuest ? { email: user.email } : null,
    allowsGuests: publicOrigin !== undefined,
  };
}

// Another website could try to use this server through the visitor's browser. It would show up
// here with its own name as the host or the origin.
function assertExpectedHost({ publicOrigin }: Site, { headers }: IncomingMessage): void {
  const host = headers.host ?? "";
  const isExpected = publicOrigin
    ? host === new URL(publicOrigin).host
    : LOCAL_HOSTS.includes(host.replace(/:\d+$/, ""));
  if (!isExpected) throw new HttpError(403, "Unknown host");
  if (headers.origin !== undefined && headers.origin !== (publicOrigin ?? `http://${host}`)) {
    throw new HttpError(403, "Other websites cannot use AuditLens");
  }
}

// Browsers say which page a request comes from, also when they send no origin. Pages on other ports
// of this computer count as other pages, although the browser sends them the same cookies.
function assertFromThisPage({ headers }: IncomingMessage): void {
  const from = headers["sec-fetch-site"];
  if (from !== undefined && from !== "same-origin" && from !== "none") {
    throw new HttpError(403, "Other websites cannot use AuditLens");
  }
}

async function startAudit(
  db: DatabaseSync,
  site: Site,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<string> {
  const { url: text } = await readJson(req);
  if (typeof text !== "string") throw new HttpError(400, "Send the address as text.");
  const input = text.trim();
  if (!input) throw new HttpError(400, "Enter the address of a page.");
  const viewerId = getViewerId(db, site, req);
  // People often leave out https://
  const url = /^[a-z][a-z\d+.-]*:\/\//i.test(input) ? input : `https://${input}`;
  try {
    await assertPublicUrl(url);
  } catch (error) {
    throw new HttpError(400, error instanceof Error ? error.message : String(error));
  }
  const max = site.publicOrigin ? MAX_UNFINISHED.public : MAX_UNFINISHED.local;
  if (viewerId !== null && countUnfinishedAudits(db, viewerId) >= max) {
    throw new HttpError(429, `You have ${max} audits waiting. Wait until one is done.`);
  }
  if (site.publicOrigin) assertRoomForAudit(db, site, req);
  return createAudit(db, url, viewerId ?? startAsGuest(db, site, req, res).id);
}

function assertRoomForAudit(db: DatabaseSync, site: Site, req: IncomingMessage): void {
  if (countQueue(db) >= MAX_QUEUE) {
    throw new HttpError(503, "Many audits are waiting right now. Try again in a few minutes.");
  }
  if (!site.limits.auditsByAddress.add(getAddress(site, req))) {
    throw new HttpError(429, "You can run five audits an hour here. Try again later.");
  }
  if (!site.limits.auditsInTotal.add("")) {
    throw new HttpError(429, "Today's audits are used up. You can still open the sample reports.");
  }
}

function sendJson(res: ServerResponse, status: number, value: unknown): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8").end(JSON.stringify(value));
}

// Only these files can be opened, whatever path is asked for.
function readPage(folder: string): PageFiles {
  const read = (name: string, type: string) => ({ type, content: readFileSync(join(folder, name)) });
  return new Map([
    ["/", read("index.html", "text/html")],
    ["/app.js", read("app.js", "text/javascript")],
    ["/style.css", read("style.css", "text/css")],
    ["/style.woff2", read("style.woff2", "font/woff2")],
  ]);
}
