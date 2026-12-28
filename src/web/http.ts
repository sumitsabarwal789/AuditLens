import type { IncomingMessage } from "node:http";

const MAX_BODY_BYTES = 10_000;

/** An error whose message is meant for the visitor. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  // Browsers let other websites send plain text without asking first, but not JSON.
  if (!req.headers["content-type"]?.startsWith("application/json")) {
    throw new HttpError(415, "Send JSON");
  }
  let body = "";
  for await (const part of req.setEncoding("utf8")) {
    body += part;
    if (body.length > MAX_BODY_BYTES) throw new HttpError(413, "This is too long.");
  }
  try {
    const value: unknown = JSON.parse(body);
    if (typeof value === "object" && value !== null) return value as Record<string, unknown>;
  } catch {
    // Answered below, like any other unusable body.
  }
  throw new HttpError(400, "Send JSON");
}
