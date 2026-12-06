import { COUNT_CAP, QUERY_TIMEOUT_MS, ROW_LIMIT } from './config';
import { copy } from './copy';
import type { Cell, FromWorker, ToWorker } from './dbworker';
import type { TableInfo } from './schema';
import { checkStatement } from './sql';

export type { Cell, TableInfo };

export interface QueryOk {
  ok: true;
  columns: string[];
  rows: Cell[][];
  total: number;
  capped: boolean;
  ms: number;
}
export interface QueryErr {
  ok: false;
  error: string;
}
export type QueryResult = QueryOk | QueryErr;

/** A read-only SQLite in a worker. If a query runs too long the worker is ended and started again. */
export class GameDb {
  schema: TableInfo[] = [];
  private worker!: Worker;
  private seq = 0;
  private pending = new Map<number, (r: QueryResult) => void>();
  private ready: Promise<void> = Promise.resolve();

  private constructor(private readonly bytes: ArrayBuffer) {}

  static async open(bytes: ArrayBuffer): Promise<GameDb> {
    const g = new GameDb(bytes);
    g.ready = g.start();
    await g.ready;
    return g;
  }

  private start(): Promise<void> {
    this.worker = new Worker(new URL('./dbworker.ts', import.meta.url), { type: 'module' });
    return new Promise((resolve, reject) => {
      this.worker.onmessage = (ev: MessageEvent<FromWorker>) => {
        const m = ev.data;
        if (m.type === 'ready') {
          this.schema = m.schema;
          this.worker.onmessage = (e2: MessageEvent<FromWorker>) => this.onMessage(e2.data);
          resolve();
        } else if (m.type === 'fatal') reject(new Error(m.message));
      };
      this.worker.onerror = (e) => reject(new Error(e.message || 'The database worker failed.'));
      const msg: ToWorker = { type: 'init', db: this.bytes.slice(0) };
      this.worker.postMessage(msg);
    });
  }

  private onMessage(m: FromWorker): void {
    if (m.type !== 'result') return;
    const cb = this.pending.get(m.id);
    if (!cb) return;
    this.pending.delete(m.id);
    cb(m.ok ? m : { ok: false, error: m.error });
  }

  async run(sql: string): Promise<QueryResult> {
    const ok = checkStatement(sql, { empty: copy.case.emptyQuery, only: copy.case.onlySelect });
    if (!ok.ok) return { ok: false, error: ok.message };
    await this.ready.catch(() => undefined);
    const id = ++this.seq;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.worker.terminate();
        resolve({ ok: false, error: copy.case.timedOut });
        this.ready = this.start();
        this.ready.catch(() => undefined);
      }, QUERY_TIMEOUT_MS);
      this.pending.set(id, (r) => {
        clearTimeout(timer);
        resolve(r);
      });
      const msg: ToWorker = { type: 'run', id, sql, limit: ROW_LIMIT, cap: COUNT_CAP };
      this.worker.postMessage(msg);
    });
  }
}
