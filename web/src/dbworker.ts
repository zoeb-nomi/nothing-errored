/// <reference lib="webworker" />
/** Runs SQLite (sql.js) off the main thread so a runaway query can be stopped by ending the worker. */
import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

export interface TableInfo {
  name: string;
  rows: number;
  columns: { name: string; type: string }[];
}
export type Cell = string | number | null;
export type ToWorker =
  | { type: 'init'; db: ArrayBuffer }
  | { type: 'run'; id: number; sql: string; limit: number; cap: number };
export type FromWorker =
  | { type: 'ready'; schema: TableInfo[] }
  | { type: 'fatal'; message: string }
  | {
      type: 'result';
      id: number;
      ok: true;
      columns: string[];
      rows: Cell[][];
      total: number;
      capped: boolean;
      ms: number;
    }
  | { type: 'result'; id: number; ok: false; error: string };

let db: Database | null = null;

const cell = (v: SqlValue): Cell => {
  if (v === null || typeof v === 'number' || typeof v === 'string') return v;
  return `[blob, ${v.length} bytes]`;
};

function schemaOf(d: Database): TableInfo[] {
  const names = d.exec(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  );
  const out: TableInfo[] = [];
  for (const row of names[0]?.values ?? []) {
    const name = String(row[0]);
    const q = `"${name.replace(/"/g, '""')}"`;
    const count = Number(d.exec(`SELECT COUNT(*) FROM ${q}`)[0]?.values[0]?.[0] ?? 0);
    const cols = (d.exec(`PRAGMA table_info(${q})`)[0]?.values ?? []).map((c) => ({
      name: String(c[1]),
      type: String(c[2] ?? ''),
    }));
    out.push({ name, rows: count, columns: cols });
  }
  return out;
}

const post = (m: FromWorker): void => (self as unknown as Worker).postMessage(m);

self.onmessage = async (ev: MessageEvent<ToWorker>) => {
  const m = ev.data;
  try {
    if (m.type === 'init') {
      const SQL = await initSqlJs({ locateFile: () => wasmUrl });
      db = new SQL.Database(new Uint8Array(m.db));
      db.run('PRAGMA query_only = 1');
      post({ type: 'ready', schema: schemaOf(db) });
      return;
    }
    if (!db) throw new Error('The database is not ready.');
    const t0 = performance.now();
    let columns: string[] = [];
    let rows: Cell[][] = [];
    let total = 0;
    let capped = false;
    for (const stmt of db.iterateStatements(m.sql)) {
      const cols = stmt.getColumnNames();
      const kept: Cell[][] = [];
      let n = 0;
      let hitCap = false;
      while (stmt.step()) {
        n++;
        if (kept.length < m.limit) kept.push(stmt.get().map(cell));
        if (n >= m.cap) {
          hitCap = true;
          break;
        }
      }
      if (cols.length > 0) {
        columns = cols;
        rows = kept;
        total = n;
        capped = hitCap;
      }
    }
    post({ type: 'result', id: m.id, ok: true, columns, rows, total, capped, ms: performance.now() - t0 });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (m.type === 'init') post({ type: 'fatal', message });
    else post({ type: 'result', id: m.id, ok: false, error: message });
  }
};
