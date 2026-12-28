import type { AuditSummary } from "../apiTypes.js";
import { checkNames, checkTypes, formatDate, shortUrl } from "./format.js";

export function EarlierAudits({ audits, currentId }: { audits: AuditSummary[]; currentId: string }) {
  return (
    <nav id="history" aria-labelledby="history-title">
      <h2 id="history-title">Earlier audits</h2>
      <ul>
        {audits.map((audit) => (
          <li key={audit.id}>
            <a href={`#${audit.id}`} aria-current={audit.id === currentId ? true : undefined}>
              <span className="history-url">{shortUrl(audit.url)}</span>
              <time>{formatDate(audit.finishedAt ?? audit.createdAt)}</time>
              <Results audit={audit} />
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Results({ audit: { status, scores } }: { audit: AuditSummary }) {
  if (status !== "completed") {
    const words = { queued: "Waiting", running: "Testing now", failed: "Failed" };
    return <span className="history-scores">{words[status]}</span>;
  }
  return (
    <span className="history-scores">
      {checkTypes.map((type) => (
        <span
          key={type}
          role="img"
          title={checkNames[type]}
          aria-label={`${checkNames[type]} ${scores[type] ?? "not tested"}`}
        >
          {scores[type] ?? "–"}
        </span>
      ))}
    </span>
  );
}
