// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { AuditDetails, AuditSummary } from "../apiTypes.js";
import { App } from "./App.js";

// Plays the server: tests change what it has saved, and it answers like the real one.
let audits: AuditDetails[];
let refusal: string | undefined;
let isServerRunning: boolean;
let startedUrls: string[];
let isSystemDark: boolean;
let user: { email: string } | null;
let allowsGuests: boolean;
let sent: { path: string; body: unknown }[];

// jsdom has the element, but not these two.
HTMLDialogElement.prototype.showModal ??= function () {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function () {
  this.open = false;
  this.dispatchEvent(new Event("close"));
};

beforeEach(() => {
  audits = [];
  refusal = undefined;
  isServerRunning = true;
  startedUrls = [];
  isSystemDark = false;
  user = { email: "ana@example.com" };
  allowsGuests = false;
  sent = [];
  window.localStorage.clear();
  vi.stubGlobal("matchMedia", () => ({
    matches: isSystemDark,
    addEventListener() {},
    removeEventListener() {},
  }));
  window.history.replaceState(null, "", "/");
  vi.stubGlobal("fetch", async (path: string, options?: RequestInit) => {
    if (!isServerRunning) throw new TypeError("Failed to fetch");
    if (options?.method === "POST") {
      if (refusal) return Response.json({ error: refusal }, { status: 400 });
      const body = JSON.parse(String(options.body));
      if (path !== "/api/audits") {
        sent.push({ path, body });
        user = path === "/api/logout" ? null : { email: body.email };
        return Response.json({ user, allowsGuests });
      }
      if (!user && !allowsGuests) return Response.json({ error: "Log in" }, { status: 401 });
      const { url } = body;
      startedUrls.push(url);
      const id = `started-${startedUrls.length}`;
      audits.unshift(audit({ id, url, status: "queued", finishedAt: null, checks: [] }));
      return Response.json({ id }, { status: 201 });
    }
    if (path === "/api/me") return Response.json({ user, allowsGuests });
    if (!user && !allowsGuests) return Response.json({ error: "Log in" }, { status: 401 });
    if (path === "/api/audits") return Response.json(audits.map(summary));
    const found = audits.find(({ id }) => path === `/api/audits/${id}`);
    return found ? Response.json(found) : Response.json({ error: "Not found" }, { status: 404 });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function audit(changes: Partial<AuditDetails> = {}): AuditDetails {
  return {
    id: "a1",
    url: "https://example.com/",
    status: "completed",
    progress: 100,
    error: null,
    createdAt: "2026-12-28 18:53:41",
    finishedAt: "2026-12-28 18:54:41",
    checks: [
      { type: "performance", status: "completed", score: 95, error: null },
      { type: "accessibility", status: "completed", score: 60, error: null },
      { type: "seo", status: "completed", score: 30, error: null },
      { type: "links", status: "failed", score: null, error: "Chrome crashed" },
    ],
    issues: [],
    comparison: null,
    ...changes,
  };
}

function summary({ comparison, issues, checks, ...rest }: AuditDetails): AuditSummary {
  const scores = Object.fromEntries(
    checks.flatMap(({ type, score }) => (score === null ? [] : [[type, score]])),
  );
  return { ...rest, scores };
}

const heading = (name: string) => screen.findByRole("heading", { level: 2, name });
const row = (name: string) => screen.getByText(name, { selector: ".score-name" }).closest("li")!;

const openAudit = (id: string) => window.history.replaceState(null, "", `/#${id}`);

test("the landing page says what AuditLens does and shows an example report", async () => {
  render(<App />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/fix first/);
  expect(document.activeElement).toBe(screen.getByLabelText("Page to audit"));
  const example = within(screen.getByRole("region", { name: /example\.com/ }));
  expect(example.getByText("Accessibility", { selector: ".score-name" })).toBeTruthy();
  expect(example.getByText("Fix first")).toBeTruthy();
});

test("the landing page links to earlier audits only when there are any", async () => {
  audits = [audit()];
  const { unmount } = render(<App />);
  await userEvent.click(await screen.findByRole("link", { name: "Your audits" }));
  await heading("example.com");
  await userEvent.click(screen.getByRole("link", { name: "AuditLens" }));
  await heading("What it checks");
  unmount();

  audits = [];
  render(<App />);
  await waitFor(() => expect(screen.queryByRole("link", { name: "Your audits" })).toBeNull());
});

test("shows an audit, with a rating for each score", async () => {
  audits = [audit()];
  openAudit("a1");
  render(<App />);
  await heading("example.com");
  expect(row("Speed").textContent).toContain("Good95");
  expect(row("Accessibility").textContent).toContain("Needs work60");
  expect(row("SEO").textContent).toContain("Poor30");
  expect(row("Links").textContent).toContain("Could not testChrome crashed");
  expect(screen.getByText("These tests found nothing to fix.")).toBeTruthy();
});

test("starts an audit and follows it until it is done", async () => {
  render(<App />);
  const input = screen.getByLabelText<HTMLInputElement>("Page to audit");
  await userEvent.type(input, "https://example.com/{Enter}");
  expect(await screen.findByText(/Waiting to start/)).toBeTruthy();
  expect(startedUrls).toEqual(["https://example.com/"]);
  expect(screen.getByLabelText<HTMLInputElement>("Page to audit").value).toBe("");
  expect(screen.queryByRole("button", { name: "Run again" })).toBeNull();

  audits[0] = audit({
    id: "started-1",
    status: "running",
    checks: audit().checks.slice(0, 1),
  });
  expect(await screen.findByText(/1 of 4 checks done/, {}, { timeout: 4000 })).toBeTruthy();
  expect(row("Accessibility").textContent).toContain("Testing now");
  expect(row("SEO").textContent).toContain("Waiting");
  expect(screen.queryByText("Fix first")).toBeNull();

  audits[0] = audit({ id: "started-1" });
  expect(await screen.findByText(/^Audited/, {}, { timeout: 4000 })).toBeTruthy();
  expect(screen.getByText("Fix first")).toBeTruthy();
}, 10_000);

test("explains why a page cannot be audited, and keeps what was typed", async () => {
  refusal = "Blocked: localhost is a private address (::1)";
  render(<App />);
  const input = screen.getByLabelText<HTMLInputElement>("Page to audit");
  await userEvent.type(input, "localhost:3000");
  await userEvent.click(screen.getByRole("button", { name: "Run audit" }));
  expect((await screen.findByRole("alert")).textContent).toBe(refusal);
  expect(input.value).toBe("localhost:3000");
  expect(input.getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(input);
});

test("run again audits the same page", async () => {
  audits = [audit()];
  openAudit("a1");
  render(<App />);
  await userEvent.click(await screen.findByRole("button", { name: "Run again" }));
  expect(await screen.findByText(/Waiting to start/)).toBeTruthy();
  expect(startedUrls).toEqual(["https://example.com/"]);
});

test("the back button returns to the audit from before", async () => {
  audits = [audit(), audit({ id: "a2", url: "https://other.com/" })];
  openAudit("a1");
  render(<App />);
  await heading("example.com");
  await userEvent.click(await screen.findByRole("link", { name: /other\.com/ }));
  await heading("other.com");
  expect(screen.getByRole("link", { current: "page" }).textContent).toContain("other.com");
  window.history.back();
  await heading("example.com");
});

test("shows what changed since the last audit", async () => {
  const issue = { severity: "high", element: null, howToFix: null } as const;
  audits = [
    audit({
      comparison: {
        scores: [
          { check: "performance", before: 62, after: 95, change: 33 },
          { check: "accessibility", before: 60, after: 60, change: 0 },
          { check: "seo", before: 40, after: 30, change: -10 },
        ],
        fixed: [
          { ...issue, check: "links", title: "Broken link (404)", element: "https://example.com/old" },
        ],
        new: [{ ...issue, check: "seo", title: "No description" }],
        remaining: [],
        notCompared: ["links"],
      },
    }),
  ];
  openAudit("a1");
  render(<App />);
  expect(await screen.findByText(/Speed rose from 62 to 95, SEO fell from 40 to 30\./)).toBeTruthy();
  expect(screen.getByText("Broken link (404): https://example.com/old")).toBeTruthy();
  expect(screen.getByText("New (1)")).toBeTruthy();
  expect(screen.getByText(/Not compared.*Links/)).toBeTruthy();
  expect(row("Speed").querySelector(".marker.before")).toBeTruthy();
  expect(row("Accessibility").querySelector(".marker.before")).toBeNull();
});

test("shows text from audited sites as text, and only links to web addresses", async () => {
  audits = [
    audit({
      issues: [
        {
          check: "performance",
          title: '<img src="x"> needs `alt`',
          severity: "critical",
          element: "<script>alert(1)</script>",
          howToFix: "See (javascript:alert(1)) or (https://web.dev/x).",
        },
      ],
    }),
  ];
  openAudit("a1");
  const { container } = render(<App />);
  const list = within((await screen.findByText("Fix first")).closest("section")!);
  expect(list.getByText('<img src="x"> needs', { exact: false })).toBeTruthy();
  expect(list.getByText("<script>alert(1)</script>")).toBeTruthy();
  expect(container.querySelector("img, script")).toBeNull();
  expect(list.getByText("alt").tagName).toBe("CODE");
  const links = list.getAllByRole<HTMLAnchorElement>("link", { hidden: true });
  expect(links.map((link) => link.href)).toEqual(["https://web.dev/x"]);
});

test("says when an audit does not exist", async () => {
  openAudit("nope");
  render(<App />);
  expect(await screen.findByText("This audit does not exist.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Run again" })).toBeNull();
});

test("says when AuditLens has stopped, and recovers when it is back", async () => {
  audits = [audit()];
  openAudit("a1");
  isServerRunning = false;
  render(<App />);
  expect(await screen.findByText(/AuditLens is not running/)).toBeTruthy();
  isServerRunning = true;
  await waitFor(() => heading("example.com"), { timeout: 4000 });
}, 10_000);

const theme = () => document.documentElement.dataset.theme;

test.each([
  [false, "light"],
  [true, "dark"],
])("starts with the computer's own setting (dark: %s)", (isDark, expected) => {
  isSystemDark = isDark;
  render(<App />);
  expect(theme()).toBe(expected);
});

test("switches between light and dark, and remembers it on every page", async () => {
  audits = [audit()];
  const { unmount } = render(<App />);
  await userEvent.click(screen.getByRole("button", { name: "Switch to dark mode" }));
  expect(theme()).toBe("dark");
  unmount();

  openAudit("a1");
  render(<App />);
  expect(theme()).toBe("dark");
  await userEvent.click(screen.getByRole("button", { name: "Switch to light mode" }));
  expect(theme()).toBe("light");
});

const card = () => within(screen.getByRole("dialog"));
const fillIn = async (email: string, password: string) => {
  await userEvent.type(card().getByLabelText("Email"), email);
  await userEvent.type(card().getByLabelText("Password"), password);
};

const openCard = () => userEvent.click(screen.getByRole("button", { name: "Log in or sign up" }));
const submit = (name: string) =>
  userEvent.click(card().getByText(name, { selector: "[type=submit]" }));

test("logs in from a card, and out again", async () => {
  user = null;
  render(<App />);
  expect(screen.queryByRole("dialog")).toBeNull();
  await openCard();
  await fillIn("ana@example.com", "correct horse");
  await submit("Log in");

  await userEvent.click(
    await screen.findByRole("button", { name: "Your account: ana@example.com" }),
  );
  expect(card().getByText("ana@example.com")).toBeTruthy();
  expect(card().queryByLabelText("Password")).toBeNull(); // no way to log in twice

  // It asks first.
  await userEvent.click(card().getByRole("button", { name: "Log out" }));
  await userEvent.click(card().getByRole("button", { name: "Stay logged in" }));
  expect(sent).toHaveLength(1);
  await userEvent.click(card().getByRole("button", { name: "Log out" }));
  expect(card().getByRole("heading", { name: "Log out?" })).toBeTruthy();
  await userEvent.click(card().getByRole("button", { name: "Log out" }));
  await screen.findByRole("button", { name: "Log in or sign up" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(sent).toEqual([
    { path: "/api/login", body: { email: "ana@example.com", password: "correct horse" } },
    { path: "/api/logout", body: {} },
  ]);
});

test("signs up from the same card", async () => {
  user = null;
  render(<App />);
  await openCard();
  await userEvent.click(card().getByRole("button", { name: "Sign up" }));
  expect(card().getByRole("heading", { name: "Create your account" })).toBeTruthy();
  await fillIn("ana@example.com", "correct horse");
  await submit("Create account");
  await screen.findByRole("button", { name: "Your account: ana@example.com" });
  expect(sent[0]?.path).toBe("/api/signup");
});

test("the card says what is wrong, and forgets the password when closed", async () => {
  user = null;
  refusal = "This email and password do not match.";
  render(<App />);
  await openCard();
  await fillIn("ana@example.com", "wrong horse");
  await submit("Log in");
  expect((await card().findByRole("alert")).textContent).toBe(refusal);

  await userEvent.click(card().getByRole("button", { name: "Close" }));
  await openCard();
  expect((card().getByLabelText("Password") as HTMLInputElement).value).toBe("");
  expect(card().getByRole("alert").textContent).toBe("");
});

test("the sidebar lists the audits by day, marks the open one and can be folded", async () => {
  const now = new Date().toISOString().slice(0, 19).replace("T", " ");
  audits = [
    audit({ id: "new", url: "https://example.com/new", createdAt: now, finishedAt: now }),
    audit({ id: "old", url: "https://example.com/old", createdAt: "2020-01-02 03:04:05" }),
  ];
  openAudit("old");
  render(<App />);
  const sidebar = within(await screen.findByRole("navigation", { name: "Your audits" }));
  const today = within(await sidebar.findByRole("group", { name: "Today" }));
  const earlier = within(sidebar.getByRole("group", { name: "Earlier" }));
  expect(today.getByRole("link").getAttribute("href")).toBe("#new");
  expect(today.getByRole("link").getAttribute("aria-current")).toBeNull();
  expect(earlier.getByRole("link").getAttribute("aria-current")).toBe("page");

  await userEvent.click(sidebar.getByRole("button", { name: "Fold the sidebar" }));
  await userEvent.click(sidebar.getByRole("button", { name: "Open the sidebar" }));
  await userEvent.click(sidebar.getByRole("button", { name: /^Your account/ }));
  expect(screen.getByRole("dialog")).toBeTruthy();
});

test("asks to log in before an audit, then starts it", async () => {
  user = null;
  render(<App />);
  await userEvent.type(screen.getByLabelText("Page to audit"), "example.com{Enter}");
  expect(await card().findByText("Log in or sign up to run this audit.")).toBeTruthy();
  expect(startedUrls).toEqual([]);
  await fillIn("ana@example.com", "correct horse");
  await submit("Log in");
  await heading("example.com");
  expect(startedUrls).toEqual(["example.com"]);
});

test("an audit from a link opens after logging in", async () => {
  user = null;
  audits = [audit()];
  openAudit("a1");
  render(<App />);
  await screen.findByText("Log in to see this audit.");
  await openCard();
  await fillIn("ana@example.com", "correct horse");
  await submit("Log in");
  await heading("example.com");
});

test("a guest can open the sample reports and run an audit", async () => {
  user = null;
  allowsGuests = true;
  audits = [audit()];
  render(<App />);
  expect(await screen.findByRole("link", { name: "See reports" })).toBeTruthy();
  expect(screen.getByText(/No account needed/)).toBeTruthy();
  await userEvent.type(screen.getByLabelText("Page to audit"), "https://example.com/new{Enter}");
  expect(await screen.findByText(/Waiting to start/)).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();

  await userEvent.click(screen.getByRole("button", { name: "Log in or sign up" }));
  expect(screen.getByText(/made as a guest/)).toBeTruthy();
});

test("the footer leads to the audit box and to logging in", async () => {
  user = null;
  render(<App />);
  const footer = within(screen.getByRole("contentinfo"));
  await userEvent.click(footer.getByRole("button", { name: "Log in" }));
  await userEvent.click(card().getByRole("button", { name: "Close" }));
  await userEvent.click(footer.getByRole("button", { name: "Run an audit" }));
  expect(document.activeElement).toBe(screen.getByLabelText("Page to audit"));
});
