import type { Result } from "lighthouse";

interface FakeAudit {
  group: string;
  weight?: number;
  score: number | null;
  displayValue?: string;
  description?: string;
  details?: unknown;
}

// The parts of a Lighthouse 13 report that the check reads.
export function report(audits: Record<string, FakeAudit>, score: number | null = 0.8, category = "performance"): Result {
  return {
    categories: {
      [category]: {
        score,
        auditRefs: Object.entries(audits).map(([id, a]) => ({
          id,
          group: a.group,
          weight: a.weight ?? 0,
        })),
      },
    },
    audits: Object.fromEntries(
      Object.entries(audits).map(([id, a]) => [id, { id, title: id, description: "", ...a }]),
    ),
  } as unknown as Result;
}
