// Shows audits and starts new ones. Text from audited sites is only ever added as text, never as HTML.

const POLL_MS = 1500;
const checks = [
  ["performance", "Speed"],
  ["accessibility", "Accessibility"],
  ["seo", "SEO"],
  ["links", "Links"],
];
const checkNames = Object.fromEntries(checks);

const $ = (id) => document.getElementById(id);
let shownId; // the audit on screen, so that a slow answer about another one is ignored
let shownUrl = "";
let pollTimer;

$("start").addEventListener("submit", (event) => {
  event.preventDefault();
  startAudit($("url").value);
});
$("again").addEventListener("click", () => startAudit(shownUrl));
window.addEventListener("hashchange", () => showAudit(location.hash.slice(1)));

const pastAudits = await loadHistory();
const firstId = location.hash.slice(1) || pastAudits[0]?.id;
if (firstId) {
  history.replaceState(null, "", `#${firstId}`); // so that the back button can return to it
  showAudit(firstId);
} else {
  $("empty").hidden = false;
}
$("url").focus();

async function startAudit(url) {
  const buttons = [$("again"), $("start").querySelector("button")];
  $("start-error").textContent = "";
  $("url").removeAttribute("aria-invalid");
  for (const button of buttons) button.disabled = true;
  try {
    const { id } = await api("/api/audits", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url }),
    });
    $("url").value = "";
    location.hash = id; // shows it, and lets the back button return to the last one
    loadHistory();
  } catch (error) {
    $("start-error").textContent = error.message;
    $("url").setAttribute("aria-invalid", "true");
    $("url").focus();
  } finally {
    for (const button of buttons) button.disabled = false;
  }
}

async function showAudit(id) {
  if (!id) return;
  clearTimeout(pollTimer);
  shownId = id;
  let audit;
  try {
    audit = await api(`/api/audits/${encodeURIComponent(id)}`);
  } catch (error) {
    if (shownId !== id) return;
    $("empty").hidden = true;
    $("report").hidden = false;
    if (error.status === 404) {
      setText($("report-status"), "This audit does not exist.");
      $("report-url").textContent = "";
      $("scores").replaceChildren();
      for (const part of ["again", "scores", "changes", "issues"]) $(part).hidden = true;
    } else {
      setText($("report-status"), error.message);
      pollTimer = setTimeout(() => showAudit(id), POLL_MS); // it may only be restarting
    }
    return;
  }
  if (shownId !== id) return;
  render(audit);

  if (isWaiting(audit)) pollTimer = setTimeout(() => showAudit(id), POLL_MS);
  loadHistory();
}

function render(audit) {
  shownUrl = audit.url;
  $("empty").hidden = true;
  $("report").hidden = false;
  $("report-url").textContent = shortUrl(audit.url);
  $("again").hidden = isWaiting(audit);
  $("scores").hidden = false;
  setText($("report-status"), describeStatus(audit));

  const current = checks.find(([type]) => !audit.checks.some((check) => check.type === type));
  $("scores").replaceChildren(
    ...checks.map(([type, name]) => {
      const check = audit.checks.find((candidate) => candidate.type === type);
      const before = audit.comparison?.scores.find((score) => score.check === type)?.before;
      const isTesting = audit.status === "running" && current?.[0] === type;
      return scoreRow(name, check, before, isTesting, isWaiting(audit));
    }),
  );

  $("changes").hidden = !audit.comparison;
  if (audit.comparison) $("changes-body").replaceChildren(...describeChanges(audit.comparison));

  // The order is only final when every check is done.
  $("issues").hidden = isWaiting(audit) || audit.status === "failed";
  $("issue-list").replaceChildren(...audit.issues.map(issueItem));
  if (audit.issues.length === 0) {
    $("issue-list").replaceChildren(element("li", "none", "These tests found nothing to fix."));
  }
}

function describeStatus({ status, error, finishedAt, checks: done }) {
  if (status === "queued") return "Waiting to start. Another audit may be running first.";
  if (status === "running") {
    return `Testing the page, ${done.length} of ${checks.length} checks done. You can leave this page.`;
  }
  if (status === "failed") return `The audit failed. ${error}`;
  return `Audited ${formatDate(finishedAt)}`;
}

function scoreRow(name, check, before, isTesting, waiting) {
  const row = element("li", "score");
  row.append(element("span", "score-name", name));
  if (!check || check.score === null) {
    const text = check ? "Could not test" : isTesting ? "Testing now" : waiting ? "Waiting" : "Not tested";
    row.classList.toggle("is-testing", isTesting);
    row.append(element("span", "score-note", text), ruler());
    if (check?.error) row.append(element("p", "score-error", check.error));
    return row;
  }

  const rating = check.score >= 90 ? "good" : check.score >= 50 ? "fair" : "poor";
  const words = { good: "Good", fair: "Needs work", poor: "Poor" };
  row.classList.add(rating);
  row.append(
    element("span", "score-note", words[rating]),
    element("span", "score-value", String(check.score)),
    ruler(check.score, before),
  );
  return row;
}

// Draws a scale from 0 to 100. The numbers are also in the text, so screen readers skip it.
function ruler(score, before) {
  const scale = element("div", "ruler");
  scale.setAttribute("aria-hidden", "true");
  if (before !== undefined && before !== score) scale.append(marker("before", before));
  if (score !== undefined) scale.append(marker("now", score));
  return scale;
}

function marker(kind, score) {
  const mark = element("span", `marker ${kind}`);
  mark.style.setProperty("--at", score);
  return mark;
}

function describeChanges({ scores, fixed, new: added, notCompared }) {
  const parts = [];
  const changed = scores.filter(({ change }) => change !== 0);
  const scoreText = changed.map(
    ({ check, before, after }) =>
      `${checkNames[check]} ${after > before ? "rose" : "fell"} from ${before} to ${after}`,
  );
  const summary = scoreText.length
    ? `${scoreText.join(", ")}. The hollow marks above show the earlier scores.`
    : "No score changed.";
  parts.push(element("p", "", summary));
  for (const [title, issues] of [["Fixed", fixed], ["New", added]]) {
    if (issues.length === 0) continue;
    const list = element("ul", "change-list");
    list.append(
      ...issues.map((issue) => {
        const item = element("li", "", issue.title);
        if (issue.check === "links" && issue.element) item.append(`: ${issue.element}`);
        return item;
      }),
    );
    parts.push(element("h4", "", `${title} (${issues.length})`), list);
  }
  if (fixed.length + added.length === 0) {
    parts.push(element("p", "", "The same issues were found as before."));
  }
  if (notCompared.length > 0) {
    const names = notCompared.map((type) => checkNames[type]).join(", ");
    parts.push(element("p", "", `Not compared, because there are not two results: ${names}.`));
  }
  return parts;
}

function issueItem({ check, title, severity, element: place, howToFix }) {
  const details = element("details");
  const summary = element("summary");
  const heading = element("span", "issue-title");
  heading.append(...formatText(title));
  summary.append(
    heading,
    element("span", "issue-check", checkNames[check]),
    element("span", `severity ${severity}`, severity[0].toUpperCase() + severity.slice(1)),
  );
  const body = element("div", "issue-body");
  if (howToFix) {
    const advice = element("p");
    advice.append(...formatText(howToFix));
    body.append(advice);
  }
  if (place) {
    const where = element("p", "", "Found at ");
    where.append(element("code", "", place));
    body.append(where);
  }
  details.append(summary, body);
  const item = element("li");
  item.append(details);
  return item;
}

// Lighthouse writes code between backticks and gives links as plain addresses.
function formatText(text) {
  return text.split(/(`[^`]+`|https?:\/\/[^\s)]+)/).map((part) => {
    if (/^`.+`$/.test(part)) return element("code", "", part.slice(1, -1));
    if (!/^https?:\/\//.test(part)) return part;
    const link = element("a", "", "guide");
    link.href = part;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.title = part;
    return link;
  });
}

async function loadHistory() {
  let audits = [];
  try {
    audits = await api("/api/audits");
  } catch {
    return audits; // the report says so when the program cannot be reached
  }
  $("history").hidden = audits.length === 0;
  $("history-list").replaceChildren(...audits.map(historyItem));
  return audits;
}

function historyItem({ id, url, status, createdAt, finishedAt, scores }) {
  const link = element("a");
  link.href = `#${id}`;
  if (id === shownId) link.setAttribute("aria-current", "true");
  const results = element("span", "history-scores");
  if (status === "completed") {
    for (const [type, name] of checks) {
      const cell = element("span", "", String(scores[type] ?? "–"));
      cell.title = name;
      cell.setAttribute("aria-label", `${name} ${scores[type] ?? "not tested"}`);
      cell.setAttribute("role", "img");
      results.append(cell);
    }
  } else {
    results.textContent = { queued: "Waiting", running: "Testing now", failed: "Failed" }[status];
  }
  link.append(
    element("span", "history-url", shortUrl(url)),
    element("time", "", formatDate(finishedAt ?? createdAt)),
    results,
  );
  const item = element("li");
  item.append(link);
  return item;
}

async function api(path, options) {
  let response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new Error("AuditLens is not running. Start it again with: npm run web");
  }
  const body = await response.json();
  if (!response.ok) throw Object.assign(new Error(body.error), { status: response.status });
  return body;
}

function element(tag, className = "", text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

// Screen readers announce every change, so leave the text alone when it is the same.
function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function isWaiting({ status }) {
  return status === "queued" || status === "running";
}

function shortUrl(url) {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

// The database saves times in UTC, as "2026-12-28 18:53:41".
function formatDate(value) {
  const date = new Date(`${value.replace(" ", "T")}Z`);
  return date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}
