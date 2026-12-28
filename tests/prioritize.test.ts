import { expect, test } from "vitest";
import { prioritize } from "../src/core/prioritize.js";

test("puts severe issues first, then those of the check that scores worst", () => {
  const issues = [
    { id: 1, severity: "medium", checkScore: 90 },
    { id: 2, severity: "critical", checkScore: 95 },
    { id: 3, severity: "medium", checkScore: 40 },
    { id: 4, severity: "medium", checkScore: 40 },
  ] as const;
  expect(prioritize(issues).map((issue) => issue.id)).toEqual([2, 3, 4, 1]);
});
