import { expect, test } from "vitest";
import { collectLinks, getLinkStatus, testLinks } from "../src/checks/links.js";

const anchor = (href: string, selector = "a") => ({ href, node: { selector } });

test("collects each web link once, without the page itself", () => {
  const links = collectLinks(
    [
      anchor("https://example.com/#top"),
      anchor("https://example.com/a#one", "nav > a"),
      anchor("https://example.com/a#two"),
      anchor("mailto:me@example.com"),
      anchor("javascript:void(0)"),
      anchor(""),
      anchor("https://other.com/"),
    ],
    "https://example.com/",
  );
  expect(links).toEqual([
    { url: "https://example.com/a", selector: "nav > a" },
    { url: "https://other.com/", selector: "a" },
  ]);
});

function linksTo(statuses: Record<string, number | Error>) {
  const links = Object.keys(statuses).map((url) => ({ url, selector: "a" }));
  return testLinks(links, async (url) => {
    const status = statuses[url];
    if (typeof status !== "number") throw status;
    return status;
  });
}

test("reports broken links, worst first, and scores the share that works", async () => {
  const result = await linksTo({
    "https://example.com/ok": 200,
    "https://example.com/down": 503,
    "https://example.com/gone": 404,
    "https://no-such-site.invalid/": new Error("Could not find the site no-such-site.invalid"),
  });
  expect(result).toMatchObject({
    type: "links",
    score: 25,
    issues: [
      { title: "Broken link (404)", severity: "high" },
      { title: "Broken link (503)", severity: "medium" },
      { title: "Link does not open", severity: "medium" },
    ],
  });
  expect(result.issues[0]?.element).toBe("https://example.com/gone");
  expect(result.issues[2]?.howToFix).toContain("Could not find the site");
});

test("does not call a link broken when the site only refuses robots", async () => {
  const result = await linksTo({ "https://a.com/": 403, "https://b.com/": 429, "https://c.com/": 999 });
  expect(result).toEqual({ type: "links", score: 100, issues: [] });
});

test("never rounds up to 100 while a link is broken", async () => {
  const statuses: Record<string, number> = { "https://example.com/gone": 404 };
  for (let i = 0; i < 199; i++) statuses[`https://example.com/${i}`] = 200;
  expect((await linksTo(statuses)).score).toBe(99);
});

test("a page without links gets a full score", async () => {
  expect((await linksTo({})).score).toBe(100);
});

test("says so when there are too many links to test them all", async () => {
  const statuses: Record<string, number> = {};
  for (let i = 0; i < 250; i++) statuses[`https://example.com/${i}`] = 200;
  const { issues } = await linksTo(statuses);
  expect(issues).toMatchObject([{ title: "Not all links were tested (200 of 250)", severity: "low" }]);
});

test("asks again with GET when HEAD says a link is broken", async () => {
  const methods: string[] = [];
  const status = await getLinkStatus("https://example.com/", async (url, method) => {
    methods.push(method);
    return { url, status: method === "HEAD" ? 404 : 200 };
  });
  expect(status).toBe(200);
  expect(methods).toEqual(["HEAD", "GET"]);
});
