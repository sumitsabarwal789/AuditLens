// Signing up, logging in and logging out. The browser remembers the login in a cookie.
import { createHash, randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { DatabaseSync } from "node:sqlite";
import { hashPassword, isPassword } from "../core/passwords.js";
import {
  createGuest,
  createSession,
  deleteOldGuests,
  createUser,
  deleteSession,
  getSessionUser,
  getUserByEmail,
  moveAudits,
  type User,
} from "../db/queries.js";
import { HttpError, readJson } from "./http.js";
import { getAddress, type Site } from "./limits.js";

// Browsers only accept a name with __Host- over https, and never from another subdomain.
const getCookieName = ({ publicOrigin }: Site) =>
  publicOrigin ? "__Host-auditlens-session" : "auditlens-session";
const SESSION_DAYS = 30;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;

// Compared with when the email is unknown, so that the answer takes as long as for a real account.
const nobodysHash = hashPassword(randomBytes(16).toString("hex"));

export function getUser(db: DatabaseSync, site: Site, req: IncomingMessage): User | undefined {
  const token = readToken(site, req);
  return token ? getSessionUser(db, hashToken(token)) : undefined;
}

export async function signUp(
  db: DatabaseSync,
  site: Site,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<User> {
  const { email, password } = await readCredentials(req);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new HttpError(400, "Enter an email address, like name@example.com.");
  }
  if (password.length < MIN_PASSWORD) {
    throw new HttpError(400, `Use at least ${MIN_PASSWORD} characters for the password.`);
  }
  if (!site.limits.signupsByAddress.add(getAddress(site, req))) {
    throw new HttpError(429, "Too many new accounts. Wait an hour and try again.");
  }
  const user = createUser(db, email, await hashPassword(password));
  if (!user) throw new HttpError(409, "This email already has an account. Log in instead.");
  startSession(db, site, req, res, user);
  return user;
}

export async function logIn(
  db: DatabaseSync,
  site: Site,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<User> {
  const { email, password } = await readCredentials(req);
  // Counted before checking, so that sending many guesses at once does not help.
  if (!site.limits.loginsByAddress.add(getAddress(site, req))) {
    throw new HttpError(429, "Too many tries. Wait 15 minutes and try again.");
  }
  if (!site.limits.loginsByEmail.add(email)) {
    throw new HttpError(429, "Too many tries for this email. Wait 15 minutes and try again.");
  }
  const user = getUserByEmail(db, email);
  const isRight = await isPassword(password, user?.passwordHash ?? (await nobodysHash));
  if (!user || !isRight) throw new HttpError(401, "This email and password do not match.");
  site.limits.loginsByEmail.clear(email);
  startSession(db, site, req, res, user);
  return user;
}

/** Lets a visitor go on without an account. The cookie is all that gives access to their audits. */
export function startAsGuest(
  db: DatabaseSync,
  site: Site,
  req: IncomingMessage,
  res: ServerResponse,
): User {
  deleteOldGuests(db);
  const guest = createGuest(db);
  startSession(db, site, req, res, guest);
  return guest;
}

export function logOut(
  db: DatabaseSync,
  site: Site,
  req: IncomingMessage,
  res: ServerResponse,
): void {
  const token = readToken(site, req);
  if (token) deleteSession(db, hashToken(token));
  setCookie(site, res, "", 0);
}

function startSession(
  db: DatabaseSync,
  site: Site,
  req: IncomingMessage,
  res: ServerResponse,
  user: User,
): void {
  const oldUser = getUser(db, site, req);
  if (oldUser?.isGuest) moveAudits(db, oldUser.id, user.id);
  const oldToken = readToken(site, req);
  if (oldToken) deleteSession(db, hashToken(oldToken));
  const token = randomBytes(32).toString("base64url");
  createSession(db, user.id, hashToken(token), SESSION_DAYS);
  setCookie(site, res, token, SESSION_DAYS * 24 * 60 * 60);
}

async function readCredentials(req: IncomingMessage): Promise<{ email: string; password: string }> {
  const { email, password } = await readJson(req);
  if (typeof email !== "string" || !email.trim()) throw new HttpError(400, "Enter your email.");
  if (typeof password !== "string" || !password) throw new HttpError(400, "Enter a password.");
  if (password.length > MAX_PASSWORD) throw new HttpError(400, "This password is too long.");
  return { email: email.trim().toLowerCase(), password };
}

// Scripts cannot read this cookie, and other websites cannot make the browser send it.
function setCookie(site: Site, res: ServerResponse, value: string, maxAge: number): void {
  res.setHeader(
    "set-cookie",
    `${getCookieName(site)}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict` +
      (site.publicOrigin ? "; Secure" : ""),
  );
}

function readToken(site: Site, req: IncomingMessage): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === getCookieName(site)) return value || undefined;
  }
  return undefined;
}

// The database only gets the hash, so reading it is not enough to log in as someone.
function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
