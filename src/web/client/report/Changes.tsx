// What changed since the page's previous audit.
import type { Comparison } from "../../../core/compareReports.js";
import type { ReportIssue } from "../../../db/queries.js";
import { checkNames } from "../shared/format.js";

export function Changes({ comparison }: { comparison: Comparison }) {
  const { scores, fixed, new: added, notCompared } = comparison;
  const changes = scores
    .filter(({ change }) => change !== 0)
    .map(
      ({ check, before, after }) =>
        `${checkNames[check]} ${after > before ? "rose" : "fell"} from ${before} to ${after}`,
    );

  return (
    <section>
      <h3>Since the last audit</h3>
      <p>
        {changes.length > 0
          ? `${changes.join(", ")}. The hollow marks above show the earlier scores.`
          : "No score changed."}
      </p>
      <ChangedIssues title="Fixed" issues={fixed} />
      <ChangedIssues title="New" issues={added} />
      {fixed.length + added.length === 0 && <p>The same issues were found as before.</p>}
      {notCompared.length > 0 && (
        <p>
          {`Not compared, because there are not two results: ${notCompared
            .map((type) => checkNames[type])
            .join(", ")}.`}
        </p>
      )}
    </section>
  );
}

function ChangedIssues({ title, issues }: { title: string; issues: ReportIssue[] }) {
  if (issues.length === 0) return null;
  return (
    <>
      <h4>{`${title} (${issues.length})`}</h4>
      <ul className="change-list">
        {issues.map((issue, index) => (
          <li key={index}>
            {/* Broken links all have the same title, so their address tells them apart. */}
            {issue.check === "links" && issue.element
              ? `${issue.title}: ${issue.element}`
              : issue.title}
          </li>
        ))}
      </ul>
    </>
  );
}
