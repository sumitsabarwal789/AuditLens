// Counts how often something happens, to stop password guessing and floods of requests.
import type { IncomingMessage } from "node:http";

export class Limit {
  private readonly counts = new Map<string, { count: number; until: number }>();

  constructor(
    private readonly max: number,
    private readonly minutes: number,
  ) {}

  /** Counts one more for this key. Returns false when there have been too many. */
  add(key: string): boolean {
    const now = Date.now();
    for (const [old, { until }] of this.counts) if (until <= now) this.counts.delete(old);
    const entry = this.counts.get(key) ?? { count: 0, until: now + this.minutes * 60_000 };
    entry.count++;
    this.counts.set(key, entry);
    return entry.count <= this.max;
  }

  clear(key: string): void {
    this.counts.delete(key);
  }
}

/** Each server has its own. "Address" is the network address that a request comes from. */
const createLimits = () => ({
  requestsByAddress: new Limit(600, 1), // the page asks for a running audit 40 times a minute
  loginsByEmail: new Limit(10, 15),
  loginsByAddress: new Limit(50, 15),
  signupsByAddress: new Limit(10, 60),
  // Only on the internet, where each audit costs money.
  auditsByAddress: new Limit(5, 60),
  auditsInTotal: new Limit(100, 24 * 60),
});

/** Where this server runs, and what it has counted so far. */
export interface Site {
  /** Such as https://example.com. Missing when AuditLens only serves this computer. */
  publicOrigin: string | undefined;
  limits: ReturnType<typeof createLimits>;
}

export const createSite = (publicOrigin?: string): Site => ({
  publicOrigin,
  limits: createLimits(),
});

export function getAddress(site: Site, req: IncomingMessage): string {
  // The host's own server passes requests on. It replaces this header if a visitor sends it.
  const real = site.publicOrigin && req.headers["x-real-ip"];
  return typeof real === "string" ? real : (req.socket.remoteAddress ?? "");
}
