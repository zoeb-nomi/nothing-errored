import { describe, expect, test } from 'vitest';
import {
  allDone,
  caseOf,
  emptyProgress,
  giveUp,
  loadProgress,
  nextOpenCase,
  parseProgress,
  resolveRoute,
  revealHint,
  routeToHash,
  saveProgress,
  submissionsLeft,
  submit,
  summary,
} from '../src/state';

const ids = ['c1', 'c2', 'c3', 'c4'];

describe('case transitions', () => {
  test('a correct first submission solves the case', () => {
    const p = submit(emptyProgress(), 'c1', true);
    expect(caseOf(p, 'c1')).toMatchObject({ status: 'solved', submissions: 1, solvedOn: 1 });
  });
  test('three wrong submissions end the case as missed and further submissions are ignored', () => {
    let p = emptyProgress();
    p = submit(p, 'c1', false);
    expect(caseOf(p, 'c1').status).toBe('open');
    expect(submissionsLeft(caseOf(p, 'c1'))).toBe(2);
    p = submit(submit(p, 'c1', false), 'c1', false);
    expect(caseOf(p, 'c1')).toMatchObject({ status: 'missed', submissions: 3, gaveUp: false });
    expect(submit(p, 'c1', true)).toBe(p);
  });
  test('a solved case does not take another submission', () => {
    const p = submit(emptyProgress(), 'c2', true);
    expect(submit(p, 'c2', false)).toBe(p);
  });
  test('hints reveal one at a time up to the available number', () => {
    let p = emptyProgress();
    for (let i = 0; i < 5; i++) p = revealHint(p, 'c1', 3);
    expect(caseOf(p, 'c1').hints).toBe(3);
    expect(caseOf(revealHint(emptyProgress(), 'c1', 0), 'c1').hints).toBe(0);
  });
  test('giving up marks the case missed', () => {
    const p = giveUp(emptyProgress(), 'c3');
    expect(caseOf(p, 'c3')).toMatchObject({ status: 'missed', gaveUp: true });
  });
  test('reducers do not mutate their input', () => {
    const p = emptyProgress();
    submit(p, 'c1', true);
    expect(p.cases).toEqual({});
  });
});

describe('summary and finish', () => {
  test('counts solved with and without hints', () => {
    let p = emptyProgress();
    p = submit(p, 'c1', true);
    p = revealHint(p, 'c2');
    p = submit(p, 'c2', true);
    p = giveUp(p, 'c3');
    expect(allDone(p, ids)).toBe(false);
    expect(nextOpenCase(p, ids)).toBe('c4');
    p = submit(p, 'c4', true);
    expect(allDone(p, ids)).toBe(true);
    expect(summary(p, ids)).toEqual({ total: 4, solved: 3, withHints: 1, withoutHints: 2, missed: 1 });
  });
});

describe('routes', () => {
  test('the empty hash opens the cold open until it has been played', () => {
    expect(resolveRoute('', emptyProgress(), ids)).toEqual({ name: 'cold' });
    expect(resolveRoute('', { ...emptyProgress(), coldDone: true }, ids)).toEqual({ name: 'list' });
    expect(resolveRoute('#start', { ...emptyProgress(), coldDone: true }, ids)).toEqual({ name: 'cold' });
  });
  test('deep links open a case', () => {
    expect(resolveRoute('#c2', emptyProgress(), ids)).toEqual({ name: 'case', id: 'c2' });
  });
  test('the reveal and the card are earned', () => {
    expect(resolveRoute('#c2/reveal', emptyProgress(), ids)).toEqual({ name: 'case', id: 'c2' });
    const solved = submit(emptyProgress(), 'c2', true);
    expect(resolveRoute('#c2/reveal', solved, ids)).toEqual({ name: 'reveal', id: 'c2' });
    expect(resolveRoute('#card', solved, ids)).toEqual({ name: 'list' });
  });
  test('unknown hashes fall back to the list', () => {
    expect(resolveRoute('#nope', emptyProgress(), ids)).toEqual({ name: 'list' });
    expect(resolveRoute('#c9', emptyProgress(), ids)).toEqual({ name: 'list' });
  });
  test('routeToHash round trips', () => {
    expect(routeToHash({ name: 'case', id: 'c3' })).toBe('#c3');
    expect(routeToHash({ name: 'reveal', id: 'c3' })).toBe('#c3/reveal');
  });
});

describe('storage', () => {
  test('saves and loads, survives garbage and a missing store', () => {
    const mem = new Map<string, string>();
    const store = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    };
    const p = submit(emptyProgress(), 'c1', true);
    saveProgress(store, p);
    expect(loadProgress(store)).toEqual(p);
    expect(parseProgress('{not json')).toEqual(emptyProgress());
    expect(parseProgress(JSON.stringify({ v: 2 }))).toEqual(emptyProgress());
    expect(loadProgress(null)).toEqual(emptyProgress());
    expect(
      parseProgress(
        JSON.stringify({
          v: 1,
          coldDone: true,
          cases: { c1: { status: 'solved', submissions: 99, hints: -4 } },
        }),
      ).cases.c1,
    ).toMatchObject({ submissions: 3, hints: 0 });
  });
});
