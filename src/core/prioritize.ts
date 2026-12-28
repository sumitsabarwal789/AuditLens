// Decides what to fix first.
import { type Severity, severities } from "../checks/types.js";

/** Severe issues come first. Among equals, the check that scores worst comes first. */
export function prioritize<T extends { severity: Severity; checkScore: number }>(
  issues: readonly T[],
): T[] {
  return issues.toSorted(
    (a, b) =>
      severities.indexOf(a.severity) - severities.indexOf(b.severity) ||
      a.checkScore - b.checkScore,
  );
}
