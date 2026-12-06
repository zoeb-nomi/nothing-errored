import { GAME_DIR } from './config';
import type { AnswerKind } from './norm';

export interface CaseDef {
  id: string;
  title: string;
  story: string;
  question: string;
  /** What exactly counts as an answer and what to submit. Shown under the question. */
  counts_as: string;
  answer_format: { kind: AnswerKind; example: string };
  answer_hash: string;
  hints: string[];
  debrief: string;
}
export interface ColdOpen {
  conversation_id: string;
  quote: string;
  query: string;
  expected_count: number;
}
export interface CasesFile {
  salt: string;
  cold_open: ColdOpen;
  cases: CaseDef[];
}
export interface Tile {
  label: string;
  value: number | string;
  unit: string;
  sql: string;
  n: number | string;
}
export interface RunShow {
  queries: string[];
  submissions: string[];
}
export interface GhostCell {
  first_correct: number;
  solved: number;
  n: number;
  broken: number;
  queries_solved: number[];
  wall_seconds_median?: number;
  show: { solved_run: RunShow | null; failed_run: RunShow | null };
}
export interface AuditModel {
  found: Record<string, number>;
  found_full: Record<string, number>;
  all_four_found: number;
  n: number;
  wall_seconds_median: number;
  queries: number[];
  queries_median: number;
  show: { queries: string[] };
}
export interface Audit {
  task: string;
  n_per_model: number;
  families: Record<string, { label: string; size: number }>;
  all_four_found_total: number;
  n_total: number;
  models: Record<string, AuditModel>;
}
export interface Ghosts {
  harness: string;
  n_per_cell: number;
  date: string;
  models: { id: string; label: string }[];
  cases: Record<string, Record<string, GhostCell>>;
  audit: Audit | null;
}

export interface GameData {
  cases: CasesFile;
  tiles: Tile[];
  ghosts: Ghosts | null;
  db: ArrayBuffer;
}

export const DEFAULT_N = 5;

async function getJson<T>(name: string): Promise<T> {
  const r = await fetch(`${GAME_DIR}${name}`, { credentials: 'omit' });
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return (await r.json()) as T;
}

/** Accepts anything shaped like ghosts.json; returns null when there is nothing usable. */
export function parseGhosts(raw: unknown): Ghosts | null {
  if (!raw || typeof raw !== 'object') return null;
  const g = raw as Partial<Ghosts>;
  if (!Array.isArray(g.models) || typeof g.cases !== 'object' || g.cases === null) return null;
  const models = g.models.filter((m) => m && typeof m.id === 'string');
  return {
    audit: parseAudit(
      (raw as { audit?: unknown }).audit,
      models.map((m) => m.id),
    ),
    harness: typeof g.harness === 'string' ? g.harness : '',
    n_per_cell: typeof g.n_per_cell === 'number' && g.n_per_cell > 0 ? g.n_per_cell : DEFAULT_N,
    date: typeof g.date === 'string' ? g.date : '',
    models,
    cases: g.cases,
  };
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** The audit block, or null when it is absent or not shaped as SPEC.md says. Model entries sit next to the summary fields. */
export function parseAudit(raw: unknown, modelIds: string[]): Audit | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  if (
    typeof a.task !== 'string' ||
    !isNum(a.n_total) ||
    !isNum(a.all_four_found_total) ||
    !isNum(a.n_per_model)
  )
    return null;
  if (!a.families || typeof a.families !== 'object') return null;
  const models: Record<string, AuditModel> = {};
  for (const id of modelIds) {
    const m = a[id] as Partial<AuditModel> | undefined;
    if (
      !m ||
      !isNum(m.n) ||
      !isNum(m.all_four_found) ||
      !isNum(m.wall_seconds_median) ||
      !isNum(m.queries_median)
    )
      continue;
    models[id] = {
      found: m.found ?? {},
      found_full: m.found_full ?? {},
      all_four_found: m.all_four_found,
      n: m.n,
      wall_seconds_median: m.wall_seconds_median,
      queries: Array.isArray(m.queries) ? m.queries.filter(isNum) : [],
      queries_median: m.queries_median,
      show: {
        queries: Array.isArray(m.show?.queries) ? m.show.queries.filter((q) => typeof q === 'string') : [],
      },
    };
  }
  if (Object.keys(models).length === 0) return null;
  return {
    task: a.task,
    n_per_model: a.n_per_model,
    families: a.families as Audit['families'],
    all_four_found_total: a.all_four_found_total,
    n_total: a.n_total,
    models,
  };
}

const isStr = (x: unknown): x is string => typeof x === 'string';

/** Throws a readable error when the game files are not shaped as SPEC.md says. */
export function validateGame(cases: unknown, tiles: unknown): void {
  const c = cases as Partial<CasesFile> | null;
  if (!c || !isStr(c.salt) || !Array.isArray(c.cases) || c.cases.length === 0)
    throw new Error('cases.json: no salt or no cases');
  const co = c.cold_open as Partial<ColdOpen> | undefined;
  if (!co || !isStr(co.query) || !isStr(co.quote) || !isNum(co.expected_count))
    throw new Error('cases.json: bad cold_open');
  for (const k of c.cases) {
    const x = k as Partial<CaseDef>;
    const ok =
      isStr(x.id) &&
      isStr(x.title) &&
      isStr(x.story) &&
      isStr(x.question) &&
      isStr(x.answer_hash) &&
      isStr(x.debrief) &&
      Array.isArray(x.hints) &&
      x.hints.every(isStr) &&
      !!x.answer_format &&
      isStr(x.answer_format.kind) &&
      isStr(x.answer_format.example);
    if (!ok) throw new Error(`cases.json: case ${String((x as { id?: unknown }).id)} is malformed`);
  }
  if (
    !Array.isArray(tiles) ||
    !tiles.every((t) => t && isStr(t.label) && (isStr(t.value) || isNum(t.value)) && isStr(t.unit))
  )
    throw new Error('console.json: tiles are malformed');
}

export async function loadGame(): Promise<GameData> {
  const [cases, tiles, dbRes] = await Promise.all([
    getJson<CasesFile>('cases.json'),
    getJson<Tile[]>('console.json'),
    fetch(`${GAME_DIR}player.db`, { credentials: 'omit' }),
  ]);
  if (!dbRes.ok) throw new Error(`player.db: ${dbRes.status}`);
  validateGame(cases, tiles);
  const db = await dbRes.arrayBuffer();
  let ghosts: Ghosts | null = null;
  try {
    ghosts = parseGhosts(await getJson<unknown>('ghosts.json'));
  } catch {
    ghosts = null;
  }
  return { cases, tiles, ghosts, db };
}

export function hasRuns(g: Ghosts | null, caseId: string): boolean {
  if (!g || g.models.length === 0) return false;
  const c = g.cases[caseId];
  return !!c && g.models.some((m) => !!c[m.id]);
}
