// Blocks private addresses such as localhost, also after redirects.
import type { LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import { request as requestHttp } from "node:http";
import { request as requestHttps } from "node:https";
import { BlockList, type LookupFunction } from "node:net";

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
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  privateAddresses.addSubnet(network, prefix, "ipv4");
  // Some networks reach IPv4 addresses through IPv6 ones that contain them (NAT64).
  privateAddresses.addSubnet(`64:ff9b::${network}`, 96 + prefix, "ipv6");
}
for (const [network, prefix] of [
  ["::", 96], // this computer, and an old way to write IPv4 addresses
  ["64:ff9b:1::", 48],
  ["100::", 64],
  ["2001::", 32], // Teredo and 6to4 (2002::) can contain a private IPv4 address
  ["2001:db8::", 32],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["fec0::", 10],
  ["ff00::", 8],
] as const) {
  privateAddresses.addSubnet(network, prefix, "ipv6");
}

/** Throws unless the URL is http(s) and every address of its host is public. */
export async function assertPublicUrl(url: string): Promise<void> {
  await resolvePublicUrl(url);
}

async function resolvePublicUrl(url: string): Promise<LookupAddress[]> {
  if (!URL.canParse(url)) throw new Error(`Not a valid URL: ${url}`);
  const { protocol, hostname, username, password } = new URL(url);
  if (protocol !== "http:" && protocol !== "https:") {
    throw new Error(`Only http and https URLs can be audited: ${url}`);
  }

  // They would be saved with the audit, where others may read them.
  if (username || password) throw new Error("Leave the name and password out of the address");

  return resolvePublicHost(hostname.replace(/^\[|\]$/g, "")); // IPv6 addresses come in brackets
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

/** Connects to addresses that were already checked. A second lookup could give a different answer. */
export function useOnly(addresses: LookupAddress[]): LookupFunction {
  return (_host, options, callback) => {
    const first = addresses[0];
    if (options.all) callback(null, addresses);
    else if (first) callback(null, first.address, first.family);
    else callback(new Error("No address"), "");
  };
}

type FetchPage = (
  url: string,
  options: { method: "GET" | "HEAD"; redirect: "manual"; signal: AbortSignal },
  addresses: LookupAddress[],
) => Promise<Pick<Response, "status" | "headers">>;

/** Like fetch, but only connects to the given addresses and does not read the page. */
export const fetchFrom: FetchPage = (url, { method, signal }, addresses) =>
  new Promise((resolve, reject) => {
    const request = url.startsWith("https:") ? requestHttps : requestHttp;
    request(
      url,
      {
        method,
        signal,
        agent: false,
        lookup: useOnly(addresses),
        headers: { accept: "*/*", "user-agent": "node" },
      },
      (response) => {
        const { location } = response.headers;
        resolve({
          status: response.statusCode ?? 0,
          headers: new Headers(location ? { location } : {}),
        });
        response.destroy();
      },
    )
      .on("error", reject)
      .end();
  });

/** Follows redirects, checking each stop, and returns the URL of the final page. */
export async function assertSafeUrl(url: string, fetchPage = fetchFrom): Promise<string> {
  return (await openSafely(url, "GET", fetchPage)).url;
}

/** Like assertSafeUrl, but also returns the status code of the final page. */
export async function openSafely(
  url: string,
  method: "GET" | "HEAD",
  fetchPage = fetchFrom,
): Promise<{ url: string; status: number }> {
  let current = url;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const addresses = await resolvePublicUrl(current);
    const response = await fetchPage(
      current,
      { method, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) },
      addresses,
    ).catch((cause: unknown) => {
      throw new Error(`Could not open ${current}`, { cause });
    });

    const { status, headers } = response;
    const location = headers.get("location");
    if (status < 300 || status > 399 || !location) return { url: current, status };
    current = new URL(location, current).href;
  }
  throw new Error(`Too many redirects: ${url}`);
}
