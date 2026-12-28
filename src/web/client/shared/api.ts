// Talks to the server.
import type { AuditDetails, AuditSummary, Me } from "../../apiTypes.js";

export class ApiError extends Error {
  constructor(
    message: string,
    /** Undefined when the server could not be reached. */
    readonly status?: number,
  ) {
    super(message);
  }
}

export const getAudits = () => request<AuditSummary[]>("/api/audits");

export const getAudit = (id: string) =>
  request<AuditDetails>(`/api/audits/${encodeURIComponent(id)}`);

export const startAudit = (url: string) =>
  post<{ id: string }>("/api/audits", { url });

export const getMe = () => request<Me>("/api/me");

export const signUp = (email: string, password: string) =>
  post<Me>("/api/signup", { email, password });

export const logIn = (email: string, password: string) =>
  post<Me>("/api/login", { email, password });

export const logOut = () => post<Me>("/api/logout", {});

const post = <T>(path: string, body: unknown) =>
  request<T>(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, options).catch(() => {
    throw new ApiError("AuditLens is not running. Start it again with: npm run web");
  });
  const body = await response.json();
  if (!response.ok) throw new ApiError(body.error, response.status);
  return body;
}
