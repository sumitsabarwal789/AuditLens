// Everything to fix, most important first. Each issue opens to show how.
import type { ReportIssue } from "../../../db/queries.js";
import { checkNames } from "../shared/format.js";
import { FormattedText } from "./FormattedText.js";

export function IssueList({ issues }: { issues: ReportIssue[] }) {
  return (
    <section className="issues">
      <h3>Fix first</h3>
      <ol id="issue-list">
        {issues.length === 0 && <li className="none">These tests found nothing to fix.</li>}
        {issues.map((issue, index) => (
          <li key={index}>
            <Issue issue={issue} />
          </li>
        ))}
      </ol>
    </section>
  );
}

function Issue({ issue: { check, title, severity, element, howToFix } }: { issue: ReportIssue }) {
  return (
    <details>
      <summary>
        <span className="issue-title">
          <FormattedText text={title} />
        </span>
        <span className="issue-check">{checkNames[check]}</span>
        <span className={`severity ${severity}`}>
          {severity.charAt(0).toUpperCase() + severity.slice(1)}
        </span>
      </summary>
      <div className="issue-body">
        {howToFix && (
          <p>
            <FormattedText text={howToFix} />
          </p>
        )}
        {element && (
          <p>
            Found at <code>{element}</code>
          </p>
        )}
      </div>
    </details>
  );
}
