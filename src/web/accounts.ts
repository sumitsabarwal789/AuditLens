// Signing up, logging in and logging out. The browser remembers the login in a cookie.
import { createHash, randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { DatabaseSync } from "node:sqlite";
import { hashPassword, isPassword } from "../core/passwords.js";
import {
  createSession,
  createUser,
  deleteSession,
  getSessionUser,
  getUserByEmail,
  type User,
} from "../db/queries.js";
import { HttpError, readJson } from "./http.js";

const COOKIE = "auditlens-session";
const SESSION_DAYS = 30;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;
const MAX_TRIES = 10;
const TRIES_MS = 15 * 60_000;

// Compared with when the email is unknown, so that the answer takes as long as for a real account.
const nobodysHash = hashPassword(randomBytes(16).toString("hex"));

export function getUser(db: DatabaseSync, req: IncomingMessage): User | undefined {
  const token = readToken(req);
  return token ? getSessionUser(db, hashToken(token)) : undefined;
}

export async function signUp(
  db: DatabaseSync,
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
  const user = createUser(db, email, await hashPassword(password));
  if (!user) throw new HttpError(409, "This email already has an account. Log in instead.");
  startSession(db, req, res, user);
  return user;
}

/** `tries` remembers the failed logins of each email address. */
export async function logIn(
  db: DatabaseSync,
  tries: LoginTries,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<User> {
  const { email, password } = await readCredentials(req);
  // Counted before checking, so that sending many guesses at once does not help.
  if (!tries.add(email)) {
    throw new HttpError(429, "Too many tries for this email. Wait 15 minutes and try again.");
  }
  const user = getUserByEmail(db, email);
  const isRight = await isPassword(password, user?.passwordHash ?? (await nobodysHash));
  if (!user || !isRight) throw new HttpError(401, "This email and password do not match.");
  tries.clear(email);
  startSession(db, req, res, user);
  return user;
}

export function logOut(db: DatabaseSync, req: IncomingMessage, res: ServerResponse): void {
  const token = readToken(req);
  if (token) deleteSession(db, hashToken(token));
  setCookie(res, "", 0);
}

export class LoginTries {
  private readonly byEmail = new Map<string, { count: number; until: number }>();

  /** Returns false when there have been too many. */
  add(email: string): boolean {
    const now = Date.now();
    for (const [key, { until }] of this.byEmail) if (until <= now) this.byEmail.delete(key);
    const tries = this.byEmail.get(email) ?? { count: 0, until: now + TRIES_MS };
    tries.count++;
    this.byEmail.set(email, tries);
    return tries.count <= MAX_TRIES;
  }

  clear(email: string): void {
    this.byEmail.delete(email);
  }
}

function startSession(
  db: DatabaseSync,
  req: IncomingMessage,
  res: ServerResponse,
  user: User,
): void {
  const oldToken = readToken(req);
  if (oldToken) deleteSession(db, hashToken(oldToken));
  const token = randomBytes(32).toString("base64url");
  createSession(db, user.id, hashToken(token), SESSION_DAYS);
  setCookie(res, token, SESSION_DAYS * 24 * 60 * 60);
}

async function readCredentials(req: IncomingMessage): Promise<{ email: string; password: string }> {
  const { email, password } = await readJson(req);
  if (typeof email !== "string" || !email.trim()) throw new HttpError(400, "Enter your email.");
  if (typeof password !== "string" || !password) throw new HttpError(400, "Enter a password.");
  if (password.length > MAX_PASSWORD) throw new HttpError(400, "This password is too long.");
  return { email: email.trim().toLowerCase(), password };
}

// Scripts cannot read this cookie, and other websites cannot make the browser send it.
// Before AuditLens goes online with https, it also needs "Secure".
function setCookie(res: ServerResponse, value: string, maxAge: number): void {
  res.setHeader(
    "set-cookie",
    `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict`,
  );
}

function readToken(req: IncomingMessage): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === COOKIE) return value || undefined;
  }
  return undefined;
}

// The database only gets the hash, so reading it is not enough to log in as someone.
function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
