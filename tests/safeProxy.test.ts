import { createServer, request, type Server } from "node:http";
import { type AddressInfo, connect } from "node:net";
import { afterEach, expect, test } from "vitest";
import { launchChrome } from "../src/checks/chrome.js";
import { startSafeProxy } from "../src/core/safeProxy.js";
import { resolvePublicHost } from "../src/core/urlSafety.js";

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

// A website on this computer that remembers which paths were requested.
async function startSite(html = "hello") {
  const hits: string[] = [];
  const server: Server = createServer((req, res) => {
    hits.push(req.url ?? "");
    res.setHeader("content-type", "text/html").end(html);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  cleanups.push(() => {
    server.closeAllConnections();
    server.close();
  });
  return { port: (server.address() as AddressInfo).port, hits };
}

// Tests have no public website, so site.test plays one. Every other host gets the real check.
const resolveHost: typeof resolvePublicHost = async (host) =>
  host === "site.test" ? [{ address: "127.0.0.1", family: 4 }] : resolvePublicHost(host);

async function startProxy() {
  const proxy = await startSafeProxy(resolveHost);
  cleanups.push(() => proxy.close());
  return proxy;
}

function getThroughProxy(proxyPort: number, url: string) {
  return new Promise<{ status?: number; body: string }>((done, fail) => {
    request({ host: "127.0.0.1", port: proxyPort, path: url, agent: false }, (res) => {
      let body = "";
      res.setEncoding("utf8").on("data", (part) => (body += part));
      res.on("end", () => done({ status: res.statusCode, body }));
    })
      .on("error", fail)
      .end();
  });
}

// Opens a tunnel, as browsers do for https, then sends a plain request through it.
function getThroughTunnel(proxyPort: number, target: string) {
  return new Promise<string>((done, fail) => {
    let received = "";
    const socket = connect(proxyPort, "127.0.0.1", () => {
      socket.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`);
    });
    socket.setEncoding("utf8").on("data", (part: string) => {
      if (!received && part.startsWith("HTTP/1.1 200")) {
        socket.write("GET /tunnel HTTP/1.1\r\nHost: site.test\r\nConnection: close\r\n\r\n");
      }
      received += part;
    });
    socket.on("close", () => done(received)).on("error", fail);
  });
}

test("passes on requests to public sites", async () => {
  const site = await startSite();
  const proxy = await startProxy();
  expect(await getThroughProxy(proxy.port, `http://site.test:${site.port}/a?b=1`)).toEqual({
    status: 200,
    body: "hello",
  });
  expect(site.hits).toEqual(["/a?b=1"]);
});

test("passes on tunnels to public sites", async () => {
  const site = await startSite();
  const proxy = await startProxy();
  expect(await getThroughTunnel(proxy.port, `site.test:${site.port}`)).toContain("hello");
  expect(site.hits).toEqual(["/tunnel"]);
});

test.each(["127.0.0.1", "localhost"])("refuses requests and tunnels to %s", async (host) => {
  const secret = await startSite("secret");
  const proxy = await startProxy();
  const response = await getThroughProxy(proxy.port, `http://${host}:${secret.port}/`);
  expect(response.status).toBe(403);
  expect(await getThroughTunnel(proxy.port, `${host}:${secret.port}`)).toMatch(/^HTTP\/1.1 403/);
  expect(await getThroughTunnel(proxy.port, `[::1]:${secret.port}`)).toMatch(/^HTTP\/1.1 403/);
  expect(secret.hits).toEqual([]);
});

test("survives a site that cannot be reached", async () => {
  const proxy = await startProxy();
  expect((await getThroughProxy(proxy.port, "http://site.test:1/")).status).toBe(502);
  expect(await getThroughTunnel(proxy.port, "site.test:1")).toMatch(/^HTTP\/1.1 502/);
});

test("a page in Chrome cannot reach private addresses", async () => {
  const secret = await startSite("secret");
  const url = `http://127.0.0.1:${secret.port}`;
  const site = await startSite(`
    <img src="${url}/image"><iframe src="${url}/frame"></iframe>
    <script>
      const tries = ["${url}/fetch", "http://localhost:${secret.port}/fetch"].map((url) =>
        fetch(url, { mode: "no-cors" }).catch(() => {}));
      Promise.all(tries).then(() => fetch("/done"));
    </script>`);
  const chrome = await launchChrome({
    resolveHost,
    startingUrl: `http://site.test:${site.port}/`,
  });
  cleanups.push(() => chrome.close());

  await expect.poll(() => site.hits, { timeout: 15_000 }).toContain("/done");
  expect(secret.hits).toEqual([]);
}, 25_000);
