/** Numbers shown from the recorded runs, computed from ghosts.json at run time. Nothing is typed in. */
import { copy } from './copy';
import { type Audit, DEFAULT_N, type GhostCell, type Ghosts, type RunShow } from './data';

export interface CellRow {
  id: string;
  label: string;
  k: number;
  n: number;
  broken: number;
  seconds: number | null;
  queries: number[];
  /** Median of the queries on solved runs, or null with none. */
  queriesMedian: number | null;
  solvedRun: RunShow | null;
  failedRun: RunShow | null;
}

export const median = (xs: number[]): number | null => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
};

export const fmtSeconds = (s: number): string => s.toFixed(1);

/** One row per model that has a cell for this case. */
export function revealRows(g: Ghosts | null, caseId: string): CellRow[] {
  if (!g) return [];
  return g.models.flatMap((m) => {
    const c: GhostCell | undefined = g.cases[caseId]?.[m.id];
    if (!c) return [];
    return [
      {
        id: m.id,
        label: m.label,
        k: c.first_correct,
        n: c.n,
        broken: c.broken ?? 0,
        seconds: typeof c.wall_seconds_median === 'number' ? c.wall_seconds_median : null,
        queries: c.queries_solved ?? [],
        queriesMedian: median(c.queries_solved ?? []),
        solvedRun: c.show?.solved_run ?? null,
        failedRun: c.show?.failed_run ?? null,
      },
    ];
  });
}

/** The one quiet line under the reveal rows. It says "every run" only when every cell is n of n with nothing broken. */
export function revealSummary(rows: CellRow[]): string {
  if (rows.length === 0) return '';
  const allCorrect = rows.every((r) => r.k === r.n && r.broken === 0);
  if (allCorrect) return copy.reveal.summaryAll(rows.length);
  const k = rows.reduce((a, r) => a + r.k, 0);
  const n = rows.reduce((a, r) => a + r.n, 0);
  const broken = rows.reduce((a, r) => a + r.broken, 0);
  const base = copy.reveal.summarySome(k, n, rows.length);
  return broken > 0 ? `${base} ${copy.reveal.summaryBroken(broken)}` : base;
}

/**
 * The model whose solved runs have the lowest median query count (ties: lower median seconds, then list order),
 * among models that have a shown solved run. Null when none has one.
 */
export function featuredRow(rows: CellRow[]): CellRow | null {
  const candidates = rows.filter(
    (r) => r.solvedRun && r.solvedRun.queries.length > 0 && r.queriesMedian !== null,
  );
  let best: CellRow | null = null;
  for (const r of candidates) {
    if (!best) best = r;
    else if ((r.queriesMedian as number) < (best.queriesMedian as number)) best = r;
    else if (
      r.queriesMedian === best.queriesMedian &&
      (r.seconds ?? Number.POSITIVE_INFINITY) < (best.seconds ?? Number.POSITIVE_INFINITY)
    )
      best = r;
  }
  return best;
}

export const runsPerCell = (g: Ghosts | null): number => g?.n_per_cell ?? DEFAULT_N;

/** First-submission totals over every case and model: "X of Y runs". Null when there are no recorded cells. */
export function toldTotals(g: Ghosts | null): { k: number; n: number } | null {
  if (!g || g.models.length === 0) return null;
  let k = 0;
  let n = 0;
  let any = false;
  for (const cell of Object.values(g.cases)) {
    for (const m of g.models) {
      const c = cell[m.id];
      if (!c) continue;
      any = true;
      k += c.first_correct;
      n += c.n;
    }
  }
  return any ? { k, n } : null;
}

export interface AuditModelRow {
  id: string;
  label: string;
  k: number;
  n: number;
  seconds: number;
  queries: number;
  shown: string[];
}

export function auditRows(g: Ghosts | null): AuditModelRow[] {
  const a = g?.audit;
  if (!g || !a) return [];
  return g.models.flatMap((m) => {
    const x = a.models[m.id];
    return x
      ? [
          {
            id: m.id,
            label: m.label,
            k: x.all_four_found,
            n: x.n,
            seconds: x.wall_seconds_median,
            queries: x.queries_median,
            shown: x.show.queries,
          },
        ]
      : [];
  });
}

/** The model with the lowest median wall time in the open audit. */
export function fastest(rows: AuditModelRow[]): AuditModelRow | null {
  let best: AuditModelRow | null = null;
  for (const r of rows) if (!best || r.seconds < best.seconds) best = r;
  return best;
}

export interface CardMeasures {
  told: string | null;
  toldNothing: string | null;
  harness: string;
  hasRuns: boolean;
}

export function cardMeasures(g: Ghosts | null): CardMeasures {
  const t = toldTotals(g);
  const a: Audit | null = g?.audit ?? null;
  const f = fastest(auditRows(g));
  return {
    told: t ? copy.card.told(t.k, t.n) : null,
    toldNothing: a
      ? copy.card.toldNothing(
          a.all_four_found_total,
          a.n_total,
          Object.keys(a.families).length,
          f ? { label: f.label, seconds: fmtSeconds(f.seconds), models: auditRows(g).length } : null,
        )
      : null,
    harness: copy.card.harness(runsPerCell(g)),
    hasRuns: t !== null,
  };
}
