import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import type { CasesFile } from '../src/data';
import { checkStatement, hasSecondStatement, stripLeadingComments } from '../src/sql';

const msg = { empty: 'EMPTY', only: 'ONLY' };
const ok = (s: string) => checkStatement(s, msg).ok;

describe('the statement rule, as harness/q.py applies it', () => {
  test('one SELECT or WITH runs', () => {
    expect(ok('SELECT 1')).toBe(true);
    expect(ok('select 1;')).toBe(true);
    expect(ok('  WITH a AS (SELECT 1) SELECT * FROM a ;  \n')).toBe(true);
    expect(ok('-- note\nSELECT 1')).toBe(true);
    expect(ok('/* note */ SELECT 1')).toBe(true);
  });
  test('anything else is refused with the plain message', () => {
    for (const s of [
      'DELETE FROM turns',
      'PRAGMA query_only = 0',
      'ATTACH DATABASE x AS y',
      'EXPLAIN SELECT 1',
      'DROP TABLE turns',
      'selectx 1',
      'INSERT INTO t VALUES (1)',
    ]) {
      expect(checkStatement(s, msg)).toEqual({ ok: false, message: 'ONLY' });
    }
  });
  test('a second statement is refused', () => {
    expect(ok('SELECT 1; SELECT 2')).toBe(false);
    expect(ok('SELECT 1; DROP TABLE turns')).toBe(false);
    expect(ok('SELECT 1;;')).toBe(true);
    expect(ok('SELECT 1; -- done')).toBe(true);
    expect(ok('SELECT 1; /* x */')).toBe(true);
    expect(ok("SELECT 1; 'x'")).toBe(false);
  });
  test('semicolons inside strings, identifiers and comments are not statement ends', () => {
    expect(ok("SELECT ';' AS x")).toBe(true);
    expect(ok("SELECT 'it''s; fine' AS x")).toBe(true);
    expect(ok('SELECT "a;b" FROM t')).toBe(true);
    expect(ok('SELECT 1 -- a; b\n')).toBe(true);
    expect(hasSecondStatement("SELECT ';'; SELECT 2")).toBe(true);
  });
  test('empty and comment-only input is "empty"', () => {
    expect(checkStatement('   ', msg)).toEqual({ ok: false, message: 'EMPTY' });
    expect(checkStatement('-- nothing', msg)).toEqual({ ok: false, message: 'EMPTY' });
    expect(stripLeadingComments('/* a */ -- b\n x')).toBe('x');
  });
  test('every hint query and both cold-open queries pass the rule (real files, else fixtures)', () => {
    const real = join(__dirname, '../public/game/cases.json');
    let file = join(__dirname, '../fixtures/cases.json');
    try {
      readFileSync(real);
      file = real;
    } catch {
      /* fixtures */
    }
    const cases = JSON.parse(readFileSync(file, 'utf8')) as CasesFile;
    expect(ok(cases.cold_open.query)).toBe(true);
    for (const c of cases.cases) {
      const last = c.hints.at(-1) ?? '';
      expect(ok(last), c.id).toBe(true);
    }
  });
});
