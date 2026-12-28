import { expect, test } from "vitest";
import { compareReports } from "../src/core/compareReports.js";
import type { Report, ReportIssue } from "../src/db/queries.js";

type Checks = Record<string, number | null>;

function saved(checks: Checks, issues: [ReportIssue["check"], string, string?][]): Report {
  return {
    checks: Object.entries(checks).map(([type, score]) => ({
      type,
      status: score === null ? "failed" : "completed",
      score,
      error: null,
    })),
    issues: issues.map(([check, title, element]) => ({
      check,
      title,
      severity: "medium",
      element: element ?? null,
      howToFix: null,
    })),
  } as Report;
}
const titles = (issues: ReportIssue[]) => issues.map((issue) => issue.title);

test("lists score changes and the issues that were fixed, new or left", () => {
  const result = compareReports(
    saved({ performance: 50, seo: 90 }, [["performance", "Slow"], ["seo", "No title"]]),
    saved({ performance: 70, seo: 80 }, [["seo", "No title"], ["seo", "No description"]]),
  );
  expect(result.scores).toEqual([
    { check: "performance", before: 50, after: 70, change: 20 },
    { check: "seo", before: 90, after: 80, change: -10 },
  ]);
  expect(titles(result.fixed)).toEqual(["Slow"]);
  expect(titles(result.new)).toEqual(["No description"]);
  expect(titles(result.remaining)).toEqual(["No title"]);
});

test("knows an issue again when only its measurement or element changed", () => {
  const result = compareReports(
    saved({ performance: 50 }, [["performance", "Unused CSS (Est savings of 15 KiB)", "a.css"]]),
    saved({ performance: 50 }, [["performance", "Unused CSS (Est savings of 9 KiB)", "b.css"]]),
  );
  expect(result).toMatchObject({ fixed: [], new: [] });
  expect(titles(result.remaining)).toEqual(["Unused CSS (Est savings of 9 KiB)"]);
});

test("tells broken links apart by their address", () => {
  const result = compareReports(
    saved({ links: 90 }, [["links", "Broken link (404)", "https://a.com/"]]),
    saved({ links: 90 }, [["links", "Broken link (404)", "https://b.com/"]]),
  );
  expect(result.fixed[0]?.element).toBe("https://a.com/");
  expect(result.new[0]?.element).toBe("https://b.com/");
});

test("does not call issues fixed when their check did not run both times", () => {
  const result = compareReports(
    saved({ performance: 50, seo: 60 }, [["seo", "No title"]]),
    saved({ performance: 50, seo: null, links: 90 }, [["links", "Broken link (404)", "x"]]),
  );
  expect(result).toMatchObject({ fixed: [], new: [], notCompared: ["seo", "links"] });
});
