// Starts a hidden Chrome that can only reach public addresses.
import { launch } from "chrome-launcher";
import { startSafeProxy } from "../core/safeProxy.js";
import type { resolvePublicHost } from "../core/urlSafety.js";

export interface SafeChrome {
  port: number;
  close: () => void;
}

export async function launchChrome(
  options: { resolveHost?: typeof resolvePublicHost; startingUrl?: string } = {},
): Promise<SafeChrome> {
  const proxy = await startSafeProxy(options.resolveHost);
  try {
    const chrome = await launch({
      startingUrl: options.startingUrl,
      chromeFlags: [
        "--headless=new",
        `--proxy-server=http://127.0.0.1:${proxy.port}`,
        "--proxy-bypass-list=<-loopback>", // Chrome normally skips the proxy for localhost
        "--force-webrtc-ip-handling-policy=disable_non_proxied_udp", // video calls skip it too
      ],
    });
    return {
      port: chrome.port,
      close() {
        chrome.kill();
        proxy.close();
      },
    };
  } catch (error) {
    proxy.close();
    throw error;
  }
}
