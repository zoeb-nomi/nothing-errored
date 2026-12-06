import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { buildCard, cardText } from '../src/card';
import { type CasesFile, type Ghosts, parseGhosts } from '../src/data';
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
  const text = cardText(buildCard(cases, played(), ghosts), 'https://example.test/play/');
  test('states solved of total and without hints', () => {
    expect(text).toContain('I solved 3 of 4 cases (2 without hints).');
  });
  test('states the harness line and n', () => {
    expect(text).toContain('Claude models in Claude Code, 5 runs per case');
    expect(text).toContain('of 5 runs per case');
  });
  test('lists each case with the models first-submission results', () => {
    expect(text).toContain('1. Fifty checks  Solved | Haiku 5.5 5/5, Sonnet 5.5 5/5, Opus 5.5 5/5');
    expect(text).toContain('2. Who told it to?  Solved with hints | Haiku 5.5 2/5');
    expect(text).toContain('3. Never reached a human  Not solved | Haiku 5.5 1/5');
  });
  test('carries the page link and no dash characters', () => {
    expect(text).toContain('https://example.test/play/');
    expect(text).not.toMatch(/[–—]/);
  });
  test('without recorded runs it says so and still states the harness line', () => {
    const none = parseGhosts(fx('ghosts-empty.json'));
    const t = cardText(buildCard(cases, played(), none), 'https://example.test/');
    expect(t).toContain('Model runs are not recorded yet.');
    expect(t).toContain('Claude models in Claude Code, 5 runs per case');
    expect(t).not.toContain('5/5');
  });
  test('works with no ghosts file at all', () => {
    const t = cardText(buildCard(cases, played(), null), 'https://example.test/');
    expect(t).toContain('3 of 4');
  });
});

describe('ghosts parsing', () => {
  test('rejects things that are not ghosts files', () => {
    expect(parseGhosts(null)).toBeNull();
    expect(parseGhosts({})).toBeNull();
    expect(parseGhosts({ models: 1, cases: {} })).toBeNull();
  });
  test('defaults n per cell to 5', () => {
    expect(parseGhosts({ models: [], cases: {} })?.n_per_cell).toBe(5);
  });
});
