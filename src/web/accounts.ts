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
import { getAddress, type Limits } from "./limits.js";

const COOKIE = "auditlens-session";
const SESSION_DAYS = 30;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;

// Compared with when the email is unknown, so that the answer takes as long as for a real account.
const nobodysHash = hashPassword(randomBytes(16).toString("hex"));

export function getUser(db: DatabaseSync, req: IncomingMessage): User | undefined {
  const token = readToken(req);
  return token ? getSessionUser(db, hashToken(token)) : undefined;
}

export async function signUp(
  db: DatabaseSync,
  limits: Limits,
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
  if (!limits.signupsByAddress.add(getAddress(req))) {
    throw new HttpError(429, "Too many new accounts. Wait an hour and try again.");
  }
  const user = createUser(db, email, await hashPassword(password));
  if (!user) throw new HttpError(409, "This email already has an account. Log in instead.");
  startSession(db, req, res, user);
  return user;
}

export async function logIn(
  db: DatabaseSync,
  limits: Limits,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<User> {
  const { email, password } = await readCredentials(req);
  // Counted before checking, so that sending many guesses at once does not help.
  if (!limits.loginsByAddress.add(getAddress(req))) {
    throw new HttpError(429, "Too many tries. Wait 15 minutes and try again.");
  }
  if (!limits.loginsByEmail.add(email)) {
    throw new HttpError(429, "Too many tries for this email. Wait 15 minutes and try again.");
  }
  const user = getUserByEmail(db, email);
  const isRight = await isPassword(password, user?.passwordHash ?? (await nobodysHash));
  if (!user || !isRight) throw new HttpError(401, "This email and password do not match.");
  limits.loginsByEmail.clear(email);
  startSession(db, req, res, user);
  return user;
}

export function logOut(db: DatabaseSync, req: IncomingMessage, res: ServerResponse): void {
  const token = readToken(req);
  if (token) deleteSession(db, hashToken(token));
  setCookie(res, "", 0);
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
