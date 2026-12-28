// Looks for broken links on the page.
import { setTimeout as sleep } from "node:timers/promises";
import { openSafely } from "../core/urlSafety.js";
import { runLighthouse } from "./lighthouse.js";
import { type CheckResult, type Issue, severities } from "./types.js";

const MAX_LINKS = 200;
const PARALLEL = 5;
const RETRY_DELAY_MS = 1000;

export interface Link {
  url: string;
  selector: string;
}

export async function checkLinks(url: string): Promise<CheckResult> {
  // Lighthouse lists the links after the page's scripts have run, so links they add count too.
  const { lhr, artifacts } = await runLighthouse(url, {
    onlyAudits: ["crawlable-anchors"],
    throttlingMethod: "provided",
  });
  return testLinks(collectLinks(artifacts.AnchorElements, lhr.finalDisplayedUrl));
}

/** Keeps each web link once. Leaves out email links and links within the page itself. */
export function collectLinks(
  anchors: { href: string; node: { selector: string } }[],
  pageUrl: string,
): Link[] {
  const links = new Map<string, Link>();
  for (const { href, node } of anchors) {
    if (!/^https?:/i.test(href) || !URL.canParse(href)) continue;
    const url = withoutHash(href);
    if (url !== withoutHash(pageUrl) && !links.has(url)) {
      links.set(url, { url, selector: node.selector });
    }
  }
  return [...links.values()];
}

export async function testLinks(links: Link[], getStatus: (url: string) => Promise<number> = (url) => getLinkStatus(url)): Promise<CheckResult> {
  const tested = links.slice(0, MAX_LINKS);
  const issues: Issue[] = [];
  const waiting = [...tested];
  async function testWaiting(): Promise<void> {
    for (let link = waiting.shift(); link; link = waiting.shift()) {
      const issue = await testLink(link, getStatus);
      if (issue) issues.push(issue);
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, testWaiting));

  const working = tested.length - issues.length;
  // Rounded down, so that 100 always means no broken links.
  const score = tested.length === 0 ? 100 : Math.floor((working / tested.length) * 100);

  if (links.length > tested.length) {
    issues.push({
      title: `Not all links were tested (${tested.length} of ${links.length})`,
      severity: "low",
      howToFix: "This page has more links than AuditLens tests, so other links may be broken too.",
    });
  }
  issues.sort((a, b) => severities.indexOf(a.severity) - severities.indexOf(b.severity));
  return { type: "links", score, issues };
}

async function testLink(
  { url, selector }: Link,
  getStatus: (url: string) => Promise<number>,
): Promise<Issue | undefined> {
  const place = `The link is at: ${selector}`;
  try {
    const status = await getStatus(url);
    if (!isBroken(status)) return undefined;
    const isGone = status < 500;
    return {
      title: `Broken link (${status})`,
      severity: isGone ? "high" : "medium",
      element: url,
      howToFix: isGone
        ? `Correct or remove this link. ${place}`
        : `The linked site has an error, which may be temporary. Try the link again later. ${place}`,
    };
  } catch (error) {
    return {
      title: "Link does not open",
      severity: "medium",
      element: url,
      howToFix: `${error instanceof Error ? error.message : error}. ${place}`,
    };
  }
}

export async function getLinkStatus(url: string, open = openSafely): Promise<number> {
  const { status } = await open(url, "HEAD");
  if (!isBroken(status)) return status;
  // Some sites answer HEAD wrongly, and some errors pass quickly. Ask again the normal way.
  await sleep(RETRY_DELAY_MS);
  return (await open(url, "GET")).status;
}

// Other errors, such as 403 and 429, often mean that a site refuses robots while visitors get in.
function isBroken(status: number): boolean {
  return status === 404 || status === 410 || (status >= 500 && status < 600);
}

function withoutHash(url: string): string {
  const parsed = new URL(url);
  parsed.hash = "";
  return parsed.href;
}
