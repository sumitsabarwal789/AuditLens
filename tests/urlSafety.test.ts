import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "vitest";
import { assertPublicUrl, assertSafeUrl, fetchFrom, openSafely } from "../src/core/urlSafety.js";

// Stands in for the network: each URL listed here redirects to its value.
function fakeFetch(redirects: Record<string, string>): typeof fetch {
  return async (input) => {
    const location = redirects[String(input)];
    return location
      ? new Response(null, { status: 302, headers: { location } })
      : new Response("ok");
  };
}

test.each([
  "http://localhost:3000/",
  "http://127.0.0.1/",
  "http://2130706433/", // 127.0.0.1 written as one number
  "http://0.0.0.0/",
  "http://10.1.2.3/",
  "http://172.16.0.1/",
  "http://192.168.1.1/",
  "http://100.64.0.1/",
  "http://169.254.169.254/latest/meta-data/", // cloud secrets
  "http://[::1]/",
  "http://[::ffff:127.0.0.1]/",
  "http://[fd00::1]/",
  "http://[fe80::1]/",
  // IPv6 addresses that contain 127.0.0.1 or 169.254.169.254
  "http://[::7f00:1]/",
  "http://[64:ff9b::7f00:1]/",
  "http://[64:ff9b::a9fe:a9fe]/",
  "http://[2002:7f00:1::]/",
])("blocks the private address %s", async (url) => {
  await expect(assertPublicUrl(url)).rejects.toThrow(/private address/);
});

test.each(["http://93.184.215.14/", "https://[2606:4700:4700::1111]/", "http://[64:ff9b::5db8:d70e]/"])(
  "allows the public address %s",
  async (url) => {
    await expect(assertPublicUrl(url)).resolves.toBeUndefined();
  },
);

test("only allows http and https", async () => {
  await expect(assertPublicUrl("file:///C:/secret.txt")).rejects.toThrow(/http/);
});

test("refuses an address with a password in it", async () => {
  await expect(assertPublicUrl("https://ana:secret@93.184.215.14/")).rejects.toThrow(/password/);
});

test("connects to the address that was checked, without looking it up again", async () => {
  const server = createServer((req, res) => {
    res.writeHead(302, { location: `/from/${req.headers.host}` }).end();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  try {
    const { port } = server.address() as AddressInfo;
    // This name does not exist, so another lookup would fail.
    const { status, headers } = await fetchFrom(
      `http://site.invalid:${port}/`,
      { method: "GET", redirect: "manual", signal: AbortSignal.timeout(5000) },
      [{ address: "127.0.0.1", family: 4 }],
    );
    expect([status, headers.get("location")]).toEqual([302, `/from/site.invalid:${port}`]);
  } finally {
    server.close();
  }
});

test("explains that the text is not a URL", async () => {
  await expect(assertPublicUrl("not a url")).rejects.toThrow(/Not a valid URL/);
});

test("returns the page that redirects lead to", async () => {
  const fetchPage = fakeFetch({ "http://93.184.215.14/": "/home" });
  expect(await assertSafeUrl("http://93.184.215.14/", fetchPage)).toBe(
    "http://93.184.215.14/home",
  );
});

test("blocks a redirect to a private address", async () => {
  const fetchPage = fakeFetch({ "http://93.184.215.14/": "http://127.0.0.1/admin" });
  await expect(assertSafeUrl("http://93.184.215.14/", fetchPage)).rejects.toThrow(
    /private address/,
  );
});

test("gives up on a redirect loop", async () => {
  const fetchPage = fakeFetch({ "http://93.184.215.14/": "http://93.184.215.14/" });
  await expect(assertSafeUrl("http://93.184.215.14/", fetchPage)).rejects.toThrow(
    /Too many redirects/,
  );
});

test("reports the status of the page that redirects lead to", async () => {
  const fetchPage: typeof fetch = async (input) =>
    String(input).endsWith("/old")
      ? new Response(null, { status: 301, headers: { location: "/gone" } })
      : new Response(null, { status: 404 });
  expect(await openSafely("http://93.184.215.14/old", "HEAD", fetchPage)).toEqual({
    url: "http://93.184.215.14/gone",
    status: 404,
  });
});
