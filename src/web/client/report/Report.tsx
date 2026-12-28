// One audit: its scores, what changed and what to fix first.
import type { AuditDetails } from "../../apiTypes.js";
import { checkTypes, formatDate, isWaiting, shortUrl } from "../shared/format.js";
import { Scenery } from "../shared/Scenery.js";
import { Changes } from "./Changes.js";
import { IssueList } from "./IssueList.js";
import { Scores } from "./Scores.js";

interface Props {
  /** Missing when it does not exist or could not be loaded yet. */
  audit: AuditDetails | undefined;
  error: string | undefined;
  isStarting: boolean;
  onStart: (url: string) => void;
}

export function Report({ audit, error, isStarting, onStart }: Props) {
  const isDone = audit && !isWaiting(audit);

  return (
    <article id="report">
      <div className="report-head">
        <Scenery />
        <div>
          {audit && <h2 id="report-url">{shortUrl(audit.url)}</h2>}
          <p id="report-status" role="status">
            {error ?? (audit && describeStatus(audit))}
          </p>
        </div>
        {isDone && (
          <button
            type="button"
            className="with-arrow"
            disabled={isStarting}
            onClick={() => onStart(audit.url)}
          >
            Run again
          </button>
        )}
      </div>
      {audit && <Scores audit={audit} />}
      {audit?.comparison && <Changes comparison={audit.comparison} />}
      {/* The order of the issues is only final when every check is done. */}
      {audit?.status === "completed" && <IssueList key={audit.id} issues={audit.issues} />}
    </article>
  );
}

function describeStatus({ status, error, createdAt, finishedAt, checks }: AuditDetails): string {
  switch (status) {
    case "queued":
      return "Waiting to start. Another audit may be running first.";
    case "running":
      return `Testing the page, ${checks.length} of ${checkTypes.length} checks done. You can leave this page.`;
    case "failed":
      return `The audit failed. ${error}`;
    case "completed":
      return `Audited ${formatDate(finishedAt ?? createdAt)}`;
  }
}
