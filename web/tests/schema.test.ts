import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import initSqlJs, { type Database } from 'sql.js';
import { beforeAll, describe, expect, test } from 'vitest';
import { schemaOf, shortValue, sqlLiteral } from '../src/schema';

let SQL: Awaited<ReturnType<typeof initSqlJs>>;
beforeAll(async () => {
  SQL = await initSqlJs();
});

describe('column values, computed from the database', () => {
  test('few short values are listed, sorted; many or long ones are not', () => {
    const d: Database = new SQL.Database();
    d.run('CREATE TABLE t(kind TEXT, n INTEGER, big INTEGER, note TEXT, empty TEXT, mixed TEXT)');
    for (let i = 0; i < 40; i++)
      d.run('INSERT INTO t VALUES (?,?,?,?,?,?)', [
        i % 2 ? 'v1' : 'v0',
        i % 3,
        i,
        `a long free text note number ${i} that goes on`,
        null,
        i < 3 ? `x${i}` : `y${i % 8}`,
      ]);
    const cols = Object.fromEntries(schemaOf(d)[0]!.columns.map((c) => [c.name, c.values]));
    expect(cols.kind).toEqual(['v0', 'v1']);
    expect(cols.n).toEqual([0, 1, 2]);
    expect(cols.big).toBeUndefined(); // 40 distinct values
    expect(cols.note).toBeUndefined(); // long text
    expect(cols.empty).toBeUndefined(); // only nulls
  });
  test('a column with 9 distinct values shows none, 8 shows all', () => {
    const d = new SQL.Database();
    d.run('CREATE TABLE t(a TEXT, b TEXT)');
    for (let i = 0; i < 9; i++) d.run('INSERT INTO t VALUES (?,?)', [`a${i}`, `b${i % 8}`]);
    const c = schemaOf(d)[0]!.columns;
    expect(c[0]!.values).toBeUndefined();
    expect(c[1]!.values).toHaveLength(8);
  });
  test('a column whose values average over 24 characters is skipped even with few values', () => {
    const d = new SQL.Database();
    d.run('CREATE TABLE t(a TEXT)');
    for (const v of ['x'.repeat(30), 'y'.repeat(40)]) d.run('INSERT INTO t VALUES (?)', [v]);
    expect(schemaOf(d)[0]!.columns[0]!.values).toBeUndefined();
  });
  test('labels are cut at 24 characters and literals are quoted', () => {
    expect(shortValue('x'.repeat(30))).toHaveLength(26);
    expect(shortValue('v0')).toBe('v0');
    expect(sqlLiteral("it's")).toBe("'it''s'");
    expect(sqlLiteral('v0')).toBe("'v0'");
    expect(sqlLiteral(1)).toBe('1');
  });
});

const dbFile = join(__dirname, '../public/game/player.db');
describe.skipIf(!existsSync(dbFile))('the shipped database', () => {
  test('agent_version is exactly v0 and v1, tool lists the tools, free text lists nothing', () => {
    const d = new SQL.Database(new Uint8Array(readFileSync(dbFile)));
    const t = Object.fromEntries(
      schemaOf(d).map((x) => [x.name, Object.fromEntries(x.columns.map((c) => [c.name, c.values]))]),
    );
    expect(t.conversations!.agent_version).toEqual(['v0', 'v1']);
    expect(t.tool_calls!.tool).toEqual(expect.arrayContaining(['check_status', 'create_ticket', 'escalate']));
    expect(t.tool_calls!.tool!.length).toBeLessThanOrEqual(8);
    expect(t.turns!.customer_msg).toBeUndefined();
    expect(t.turns!.agent_msg).toBeUndefined();
    expect(t.tool_calls!.args).toBeUndefined();
    expect(t.conversations!.conversation_id).toBeUndefined();
  });
});
