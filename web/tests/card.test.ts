import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { buildCard, cardLines, cardText } from '../src/card';
import { type CasesFile, type Ghosts, parseGhosts } from '../src/data';
import { cardMeasures } from '../src/measures';
import { emptyProgress, giveUp, revealHint, submit } from '../src/state';

const fx = (f: string): unknown => JSON.parse(readFileSync(join(__dirname, '../fixtures', f), 'utf8'));
const cases = (fx('cases.json') as CasesFile).cases;
const ghosts = parseGhosts(fx('ghosts.json')) as Ghosts;

function played() {
  let p = emptyProgress();
  p = submit(p, 'c1', true);
  p = revealHint(revealHint(p, 'c2'), 'c2');
  p = submit(p, 'c2', true);
  p = giveUp(p, 'c3');
  p = submit(p, 'c4', true);
  return p;
}

describe('result card text', () => {
  const text = cardText(buildCard(cases, played(), ghosts, 'https://example.test/play/'));
  test('states solved of total and without hints', () => {
    expect(text).toContain('Nothing Errored: I solved 3 of 4 cases (2 without hints).');
  });
  test('the two measurements, computed from the data', () => {
    // fixture: 4 cases x 3 models of first_correct over n=5, audit 14 of 15, shortest median 19.2
    const total = Object.values(ghosts.cases).flatMap((c) => Object.values(c));
    const k = total.reduce((a, c) => a + c.first_correct, 0);
    const n = total.reduce((a, c) => a + c.n, 0);
    const audit =
      'Given no case: 14 of 15 runs submitted at least one id from all four kinds. Claude Sonnet 5.5: median 19.2 seconds, the shortest of the three. Not a ranking.';
    const cases = `Given the cases: ${k} of ${n} runs correct on the first submission.`;
    expect(text).toContain(audit);
    expect(text).toContain(cases);
    // the player's result first, then the open audit line, then the cases line
    expect(text.indexOf('I solved')).toBeLessThan(text.indexOf(audit));
    expect(text.indexOf(audit)).toBeLessThan(text.indexOf(cases));
  });
  test('harness line with n per cell, the synthetic note, the name and the site', () => {
    expect(text).toContain('Claude models in Claude Code, 5 runs per cell. Synthetic logs.');
    expect(text.trimEnd().split('\n').pop()).toBe('Nothing Errored, example.test/play/');
  });
  test('no dash characters, no per-case table', () => {
    expect(text).not.toMatch(/[–—]/);
    expect(text).not.toContain('Fifty checks');
  });
  test('without recorded runs it says so and still states the harness line', () => {
    const none = parseGhosts(fx('ghosts-empty.json'));
    const lines = cardLines(buildCard(cases, played(), none, 'x.test'));
    expect(lines[0]).toBe('Model runs are not recorded yet.');
    expect(lines.at(-1)).toContain('Claude models in Claude Code, 5 runs per cell');
  });
  test('without an audit block only the first measurement shows', () => {
    const g = parseGhosts(fx('ghosts-partial.json')) as Ghosts;
    const m = cardMeasures(g);
    expect(m.told).toMatch(/^Given the cases: \d+ of \d+ runs/);
    expect(m.toldNothing).toBeNull();
  });
  test('works with no ghosts file at all', () => {
    expect(cardText(buildCard(cases, played(), null, 'x.test'))).toContain('3 of 4');
  });
});

describe('ghosts parsing', () => {
  test('rejects things that are not ghosts files', () => {
    expect(parseGhosts(null)).toBeNull();
    expect(parseGhosts({})).toBeNull();
    expect(parseGhosts({ models: 1, cases: {} })).toBeNull();
  });
  test('defaults n per cell to 5 and audit to null', () => {
    const g = parseGhosts({ models: [], cases: {} });
    expect(g?.n_per_cell).toBe(5);
    expect(g?.audit).toBeNull();
  });
  test('reads the audit block next to the model ids', () => {
    expect(ghosts.audit?.all_four_found_total).toBe(14);
    expect(ghosts.audit?.models['claude-sonnet-5-5']?.wall_seconds_median).toBe(19.2);
  });
  test('ignores a malformed audit block', () => {
    expect(
      parseGhosts({ models: [{ id: 'm', label: 'M' }], cases: {}, audit: { task: 1 } })?.audit,
    ).toBeNull();
  });
});
