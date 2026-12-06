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
  show: { solved_run: RunShow | null; failed_run: RunShow | null };
}
export interface Ghosts {
  harness: string;
  n_per_cell: number;
  date: string;
  models: { id: string; label: string }[];
  cases: Record<string, Record<string, GhostCell>>;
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
  return {
    harness: typeof g.harness === 'string' ? g.harness : '',
    n_per_cell: typeof g.n_per_cell === 'number' && g.n_per_cell > 0 ? g.n_per_cell : DEFAULT_N,
    date: typeof g.date === 'string' ? g.date : '',
    models: g.models.filter((m) => m && typeof m.id === 'string'),
    cases: g.cases,
  };
}

export async function loadGame(): Promise<GameData> {
  const [cases, tiles, dbRes] = await Promise.all([
    getJson<CasesFile>('cases.json'),
    getJson<Tile[]>('console.json'),
    fetch(`${GAME_DIR}player.db`, { credentials: 'omit' }),
  ]);
  if (!dbRes.ok) throw new Error(`player.db: ${dbRes.status}`);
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
