import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { type Ghosts, parseGhosts } from '../src/data';
import {
  auditRows,
  fastest,
  featuredRow,
  fmtSeconds,
  median,
  revealRows,
  revealSummary,
  toldTotals,
} from '../src/measures';

const fx = (f: string): Ghosts =>
  parseGhosts(JSON.parse(readFileSync(join(__dirname, '../fixtures', f), 'utf8'))) as Ghosts;
const real = join(__dirname, '../public/game/ghosts.json');

describe('reveal summary line, as a template over the counts', () => {
  test('every cell n of n and nothing broken: says every run', () => {
    const g = fx('ghosts.json');
    // fixture c1 is 5 of 5 for all three models
    const rows = revealRows(g, 'c1');
    expect(rows).toHaveLength(3);
    expect(revealSummary(rows)).toBe('All three models were correct on their first submission in every run.');
  });
  test('a cell that is 3 of 5 does not say every run and gives the counts', () => {
    const g = fx('ghosts-partial.json');
    const rows = revealRows(g, 'c1');
    const text = revealSummary(rows);
    expect(text).not.toContain('every run');
    expect(text).toContain('Correct on the first submission:');
    const k = rows.reduce((a, r) => a + r.k, 0);
    const n = rows.reduce((a, r) => a + r.n, 0);
    expect(text).toContain(`${k} of ${n} runs across 3 models.`);
  });
  test('a broken run is named and counted as not correct', () => {
    const g = fx('ghosts-partial.json');
    expect(revealSummary(revealRows(g, 'c1'))).toContain('1 run broken, counted as not correct.');
  });
  test('a broken run alone stops "every run" even when k equals n', () => {
    const g = fx('ghosts.json');
    const rows = revealRows(g, 'c1');
    rows[0]!.broken = 1;
    expect(revealSummary(rows)).not.toContain('every run');
  });
  test('one model, and no rows', () => {
    const g = fx('ghosts.json');
    const rows = revealRows(g, 'c1').slice(0, 1);
    expect(revealSummary(rows)).toBe('The model was correct on its first submission in every run.');
    expect(revealSummary([])).toBe('');
  });
  test('rows carry median seconds and query counts from the data', () => {
    const r = revealRows(fx('ghosts.json'), 'c2')[0]!;
    expect(r.seconds).toBe(12.3);
    expect(r.queries).toEqual([4, 6, 5, 7]);
  });
  test('a cell with no wall seconds still renders (seconds null)', () => {
    const g = fx('ghosts.json');
    delete (g.cases.c1!['claude-haiku-5-5'] as { wall_seconds_median?: number }).wall_seconds_median;
    expect(revealRows(g, 'c1')[0]!.seconds).toBeNull();
  });
});

describe('the featured run: lowest median queries, ties broken by median seconds', () => {
  const g = fx('ghosts.json');
  test('medians', () => {
    expect(median([3, 4, 3, 5, 3])).toBe(3);
    expect(median([2, 4])).toBe(3);
    expect(median([])).toBeNull();
  });
  test('case 1 fixture: Sonnet and Opus tie on 2 queries, Sonnet is faster', () => {
    const rows = revealRows(g, 'c1');
    expect(rows.map((r) => r.queriesMedian)).toEqual([3, 2, 2]);
    expect(featuredRow(rows)?.label).toBe('Claude Sonnet 5.5');
    rows[1]!.seconds = 30;
    expect(featuredRow(rows)?.label).toBe('Claude Opus 5.5');
  });
  test('a model with no shown solved run is never featured, and none at all gives null', () => {
    const rows = revealRows(g, 'c1');
    for (const r of rows) r.solvedRun = null;
    expect(featuredRow(rows)).toBeNull();
    expect(featuredRow([])).toBeNull();
  });
});

describe('audit rows', () => {
  const g = fx('ghosts.json');
  test('one row per model, fastest by median wall time', () => {
    const rows = auditRows(g);
    expect(rows).toHaveLength(3);
    expect(fastest(rows)?.label).toBe('Claude Sonnet 5.5');
    expect(fmtSeconds(fastest(rows)!.seconds)).toBe('19.2');
  });
  test('totals', () => {
    expect(toldTotals(g)).toEqual({ k: 47, n: 60 });
    expect(toldTotals(null)).toBeNull();
  });
});

describe.skipIf(!existsSync(real))('the real ghosts.json', () => {
  const g = parseGhosts(JSON.parse(readFileSync(real, 'utf8'))) as Ghosts;
  test('parses, has the audit block and per cell seconds', () => {
    expect(g.audit).not.toBeNull();
    expect(auditRows(g).length).toBe(g.models.length);
    for (const c of Object.values(g.cases))
      for (const cell of Object.values(c)) expect(typeof cell.wall_seconds_median).toBe('number');
  });
});
