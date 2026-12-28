// Blocks private addresses such as localhost, also after redirects.
import type { LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import { BlockList } from "node:net";

const MAX_REDIRECTS = 10;
const TIMEOUT_MS = 15_000;

const privateAddresses = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  privateAddresses.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  privateAddresses.addSubnet(network, prefix, "ipv6");
}

/** Throws unless the URL is http(s) and every address of its host is public. */
export async function assertPublicUrl(url: string): Promise<void> {
  if (!URL.canParse(url)) throw new Error(`Not a valid URL: ${url}`);
  const { protocol, hostname } = new URL(url);
  if (protocol !== "http:" && protocol !== "https:") {
    throw new Error(`Only http and https URLs can be audited: ${url}`);
  }

  await resolvePublicHost(hostname.replace(/^\[|\]$/g, "")); // IPv6 addresses come in brackets
}

/** Looks up a host's addresses. Throws if there are none or if any of them is private. */
export async function resolvePublicHost(host: string): Promise<LookupAddress[]> {
  const addresses = await lookup(host, { all: true }).catch((cause: unknown) => {
    throw new Error(`Could not find the site ${host}`, { cause });
  });
  for (const { address, family } of addresses) {
    if (privateAddresses.check(address, family === 6 ? "ipv6" : "ipv4")) {
      throw new Error(`Blocked: ${host} is a private address (${address})`);
    }
  }
  return addresses;
}

/** Follows redirects, checking each stop, and returns the URL of the final page. */
export async function assertSafeUrl(url: string, fetchPage: typeof fetch = fetch): Promise<string> {
  return (await openSafely(url, "GET", fetchPage)).url;
}

/** Like assertSafeUrl, but also returns the status code of the final page. */
export async function openSafely(
  url: string,
  method: "GET" | "HEAD",
  fetchPage: typeof fetch = fetch,
): Promise<{ url: string; status: number }> {
  let current = url;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    await assertPublicUrl(current);
    const response = await fetchPage(current, {
      method,
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch((cause: unknown) => {
      throw new Error(`Could not open ${current}`, { cause });
    });
    await response.body?.cancel();

    const { status, headers } = response;
    const location = headers.get("location");
    if (status < 300 || status > 399 || !location) return { url: current, status };
    current = new URL(location, current).href;
  }
  throw new Error(`Too many redirects: ${url}`);
}
