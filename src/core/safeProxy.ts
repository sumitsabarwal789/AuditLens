// A small local proxy that Chrome sends all its traffic through. It refuses private addresses, so
// a page's scripts, images and redirects cannot reach them either.
import { Agent, createServer, request } from "node:http";
import { type AddressInfo, connect, type LookupFunction } from "node:net";
import type { Duplex } from "node:stream";
import { resolvePublicHost } from "./urlSafety.js";

export interface SafeProxy {
  port: number;
  close: () => void;
}

export async function startSafeProxy(resolveHost = resolvePublicHost): Promise<SafeProxy> {
  const agent = new Agent({ keepAlive: true });
  const tunnels = new Set<Duplex>();

  // Plain http: the browser sends the full URL and the proxy makes the request.
  const server = createServer(async (req, res) => {
    const refuse = (status: number) => {
      if (res.headersSent) res.destroy();
      else res.writeHead(status).end();
    };
    const target = parseUrl(req.url ?? "");
    if (!target) return refuse(400);
    const addresses = await resolveHost(getHost(target)).catch(() => undefined);
    if (!addresses) return refuse(403);

    const { "proxy-connection": _, ...headers } = req.headers;
    const outgoing = request(
      {
        agent,
        host: getHost(target),
        port: target.port || 80,
        path: target.pathname + target.search,
        method: req.method,
        headers,
        lookup: useOnly(addresses),
      },
      (incoming) => {
        res.writeHead(incoming.statusCode ?? 502, incoming.rawHeaders);
        incoming.on("error", () => res.destroy()).pipe(res);
      },
    );
    outgoing.on("error", () => refuse(502));
    res.on("close", () => outgoing.destroy());
    req.pipe(outgoing);
  });

  // https and WebSockets: the browser asks for a tunnel to a host and encrypts what goes through it.
  server.on("connect", async (req, browser, head) => {
    tunnels.add(browser);
    browser.on("close", () => tunnels.delete(browser)).on("error", () => browser.destroy());
    const refuse = (status: string) => browser.end(`HTTP/1.1 ${status}\r\n\r\n`);

    const target = parseUrl(`http://${req.url}`);
    if (!target) return refuse("400 Bad Request");
    const addresses = await resolveHost(getHost(target)).catch(() => undefined);
    if (!addresses) return refuse("403 Forbidden");
    if (browser.destroyed) return;

    let isOpen = false;
    const site = connect({
      host: getHost(target),
      port: Number(target.port || 80), // URL leaves out port 80, the default for http
      lookup: useOnly(addresses),
    });
    site.on("connect", () => {
      isOpen = true;
      browser.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length > 0) site.write(head);
      site.pipe(browser).pipe(site);
    });
    site.on("error", () => (isOpen ? browser.destroy() : refuse("502 Bad Gateway")));
    browser.on("close", () => site.destroy());
  });

  await new Promise<void>((done, fail) => {
    server.once("error", fail).listen(0, "127.0.0.1", done);
  });
  return {
    port: (server.address() as AddressInfo).port,
    close() {
      for (const tunnel of tunnels) tunnel.destroy();
      server.closeAllConnections();
      server.close();
      agent.destroy();
    },
  };
}

// Connects to the addresses that were just checked. A second lookup could give a different answer.
function useOnly(addresses: { address: string; family: number }[]): LookupFunction {
  return (_host, options, callback) => {
    const first = addresses[0];
    if (options.all) callback(null, addresses);
    else if (first) callback(null, first.address, first.family);
    else callback(new Error("No address"), "");
  };
}

function parseUrl(url: string): URL | undefined {
  const parsed = URL.canParse(url) ? new URL(url) : undefined;
  return parsed?.protocol === "http:" ? parsed : undefined;
}

function getHost(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, ""); // IPv6 addresses come in brackets
}
