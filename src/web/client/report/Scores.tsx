// The score of each check, on a ruler from 0 to 100.
import type { CSSProperties } from "react";
import type { ReportCheck } from "../../../db/queries.js";
import type { AuditDetails } from "../../apiTypes.js";
import { checkNames, checkTypes, isWaiting } from "../shared/format.js";

type Props = { audit: Pick<AuditDetails, "status" | "checks" | "comparison"> };

export function Scores({ audit }: Props) {
  const find = (type: string) => audit.checks.find((check) => check.type === type);
  const nextType = checkTypes.find((type) => !find(type));

  return (
    <ul className="scores">
      {checkTypes.map((type) => (
        <Score
          key={type}
          name={checkNames[type]}
          check={find(type)}
          before={audit.comparison?.scores.find(({ check }) => check === type)?.before}
          isTesting={audit.status === "running" && type === nextType}
          isWaiting={isWaiting(audit)}
        />
      ))}
    </ul>
  );
}

interface ScoreProps {
  name: string;
  check: ReportCheck | undefined;
  before: number | undefined;
  isTesting: boolean;
  isWaiting: boolean;
}

function Score({ name, check, before, isTesting, isWaiting }: ScoreProps) {
  const score = check?.score ?? undefined;
  if (score === undefined) {
    let note = "Not tested";
    if (check) note = "Could not test";
    else if (isTesting) note = "Testing now";
    else if (isWaiting) note = "Waiting";
    return (
      <li className={isTesting ? "score is-testing" : "score"}>
        <span className="score-name">{name}</span>
        <span className="score-note">{note}</span>
        <Ruler />
        {check?.error && <p className="score-error">{check.error}</p>}
      </li>
    );
  }

  const [rating, note] =
    score >= 90 ? ["good", "Good"] : score >= 50 ? ["fair", "Needs work"] : ["poor", "Poor"];
  return (
    <li className={`score ${rating}`}>
      <span className="score-name">{name}</span>
      <span className="score-note">{note}</span>
      <span className="score-value">{score}</span>
      <Ruler score={score} before={before} />
    </li>
  );
}

// The numbers are also in the text, so screen readers skip the ruler.
function Ruler({ score, before }: { score?: number; before?: number | undefined }) {
  return (
    <div className="ruler" aria-hidden="true">
      {before !== undefined && before !== score && <Marker kind="before" at={before} />}
      {score !== undefined && <Marker kind="now" at={score} />}
    </div>
  );
}

function Marker({ kind, at }: { kind: "before" | "now"; at: number }) {
  return <span className={`marker ${kind}`} style={{ "--at": at } as CSSProperties} />;
}
