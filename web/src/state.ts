/**
 * Progress and navigation as pure functions: no DOM, no storage inside the reducers.
 * The page keeps one Progress value, replaces it through these functions, and saves it.
 */
import { MAX_HINTS, MAX_SUBMISSIONS, STORAGE_KEY } from './config';

export type CaseStatus = 'open' | 'solved' | 'missed';

export interface CaseProgress {
  status: CaseStatus;
  /** Submissions used, 0 to 3. */
  submissions: number;
  /** Hints shown, 0 to 3. */
  hints: number;
  /** Which submission was correct, when solved. */
  solvedOn: number | null;
  gaveUp: boolean;
  /** The accepted answer as the player typed it, kept for the reveal. Absent in older saves. */
  answer?: string;
  /** The last query that ran without an error when the answer was accepted. */
  query?: string;
}
export interface Progress {
  v: 1;
  coldDone: boolean;
  cases: Record<string, CaseProgress>;
}

export const emptyCase = (): CaseProgress => ({
  status: 'open',
  submissions: 0,
  hints: 0,
  solvedOn: null,
  gaveUp: false,
});
export const emptyProgress = (): Progress => ({ v: 1, coldDone: false, cases: {} });
export const caseOf = (p: Progress, id: string): CaseProgress => p.cases[id] ?? emptyCase();

const withCase = (p: Progress, id: string, c: CaseProgress): Progress => ({
  ...p,
  cases: { ...p.cases, [id]: c },
});

export function markColdDone(p: Progress): Progress {
  return p.coldDone ? p : { ...p, coldDone: true };
}

export function revealHint(p: Progress, id: string, available = MAX_HINTS): Progress {
  const c = caseOf(p, id);
  const cap = Math.min(MAX_HINTS, available);
  if (c.hints >= cap) return p;
  return withCase(p, id, { ...c, hints: c.hints + 1 });
}

/** Records one submission. Only an open case accepts one; a spent case ignores it. */
export function submit(p: Progress, id: string, correct: boolean, answer?: string, query?: string): Progress {
  const c = caseOf(p, id);
  if (c.status !== 'open' || c.submissions >= MAX_SUBMISSIONS) return p;
  const used = c.submissions + 1;
  if (correct) {
    const kept = answer?.trim().slice(0, 300);
    return withCase(p, id, {
      ...c,
      submissions: used,
      status: 'solved',
      solvedOn: used,
      ...(kept ? { answer: kept } : {}),
      ...(query?.trim() ? { query: query.trim().slice(0, 4000) } : {}),
    });
  }
  return withCase(p, id, { ...c, submissions: used, status: used >= MAX_SUBMISSIONS ? 'missed' : 'open' });
}

export function giveUp(p: Progress, id: string): Progress {
  const c = caseOf(p, id);
  if (c.status !== 'open') return p;
  return withCase(p, id, { ...c, status: 'missed', gaveUp: true });
}

export const submissionsLeft = (c: CaseProgress): number => Math.max(0, MAX_SUBMISSIONS - c.submissions);
export const isDone = (c: CaseProgress): boolean => c.status !== 'open';
export const doneCount = (p: Progress, ids: string[]): number =>
  ids.filter((i) => isDone(caseOf(p, i))).length;
export const allDone = (p: Progress, ids: string[]): boolean =>
  ids.length > 0 && doneCount(p, ids) === ids.length;

export interface Summary {
  total: number;
  solved: number;
  withHints: number;
  withoutHints: number;
  missed: number;
}
export function summary(p: Progress, ids: string[]): Summary {
  let solved = 0;
  let withHints = 0;
  let missed = 0;
  for (const id of ids) {
    const c = caseOf(p, id);
    if (c.status === 'solved') {
      solved++;
      if (c.hints > 0) withHints++;
    } else if (c.status === 'missed') missed++;
  }
  return { total: ids.length, solved, withHints, withoutHints: solved - withHints, missed };
}

/** The first case that is not done, or null. */
export function nextOpenCase(p: Progress, ids: string[]): string | null {
  return ids.find((i) => !isDone(caseOf(p, i))) ?? null;
}

// ------------------------------------------------------------------ routes

export type Route =
  | { name: 'cold' }
  | { name: 'list' }
  | { name: 'case'; id: string }
  | { name: 'reveal'; id: string }
  | { name: 'audit' }
  | { name: 'card' }
  | { name: 'about' };

export function routeToHash(r: Route): string {
  switch (r.name) {
    case 'cold':
      return '#start';
    case 'list':
      return '#cases';
    case 'case':
      return `#${r.id}`;
    case 'reveal':
      return `#${r.id}/reveal`;
    case 'audit':
      return '#audit';
    case 'card':
      return '#card';
    case 'about':
      return '#about';
  }
}

/** Reads a hash into a route, then applies the rules: the reveal and the card are earned, not typed in. */
export function resolveRoute(hash: string, p: Progress, ids: string[], hasAudit = true): Route {
  const h = hash.replace(/^#/, '');
  if (h === '') return p.coldDone ? { name: 'list' } : { name: 'cold' };
  if (h === 'start') return { name: 'cold' };
  if (h === 'cases') return { name: 'list' };
  if (h === 'about') return { name: 'about' };
  if (h === 'audit') return allDone(p, ids) && hasAudit ? { name: 'audit' } : { name: 'list' };
  if (h === 'card') return allDone(p, ids) ? { name: 'card' } : { name: 'list' };
  const m = /^([\w-]+)(\/reveal)?$/.exec(h);
  if (m && ids.includes(m[1]!)) {
    const id = m[1]!;
    if (!m[2]) return { name: 'case', id };
    return isDone(caseOf(p, id)) ? { name: 'reveal', id } : { name: 'case', id };
  }
  return { name: 'list' };
}

// ------------------------------------------------------------------ storage

export interface KV {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export function parseProgress(raw: string | null): Progress {
  if (!raw) return emptyProgress();
  try {
    const o = JSON.parse(raw) as Partial<Progress>;
    if (o?.v !== 1 || typeof o.cases !== 'object' || o.cases === null) return emptyProgress();
    const cases: Record<string, CaseProgress> = {};
    for (const [id, c] of Object.entries(o.cases)) {
      const x = c as Partial<CaseProgress>;
      cases[id] = reconcile({
        status: x.status === 'solved' || x.status === 'missed' ? x.status : 'open',
        submissions: clamp(x.submissions, 0, MAX_SUBMISSIONS),
        hints: clamp(x.hints, 0, MAX_HINTS),
        solvedOn: typeof x.solvedOn === 'number' ? x.solvedOn : null,
        gaveUp: x.gaveUp === true,
        ...(typeof x.answer === 'string' && x.answer.trim() ? { answer: x.answer.trim().slice(0, 300) } : {}),
        ...(typeof x.query === 'string' && x.query.trim() ? { query: x.query.trim().slice(0, 4000) } : {}),
      });
    }
    return { v: 1, coldDone: o.coldDone === true, cases };
  } catch {
    return emptyProgress();
  }
}
/** Makes the stored status agree with the submission count, so edited storage cannot leave a dead form. */
export function reconcile(c: CaseProgress): CaseProgress {
  if (c.status === 'solved') {
    if (c.submissions === 0) return { ...emptyCase(), hints: c.hints };
    const on =
      c.solvedOn !== null && c.solvedOn >= 1 && c.solvedOn <= c.submissions ? c.solvedOn : c.submissions;
    return { ...c, solvedOn: on, gaveUp: false };
  }
  if (c.status === 'missed')
    return { ...c, solvedOn: null, gaveUp: c.submissions < MAX_SUBMISSIONS ? true : c.gaveUp };
  if (c.submissions >= MAX_SUBMISSIONS) return { ...c, status: 'missed', solvedOn: null };
  return { ...c, solvedOn: null, gaveUp: false };
}

const clamp = (n: unknown, lo: number, hi: number): number =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.trunc(n))) : lo;

export function loadProgress(store: KV | null): Progress {
  try {
    return parseProgress(store?.getItem(STORAGE_KEY) ?? null);
  } catch {
    return emptyProgress();
  }
}
export function saveProgress(store: KV | null, p: Progress): void {
  try {
    store?.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    /* private mode or full: progress then lasts for this visit only */
  }
}
export function clearProgress(store: KV | null): void {
  try {
    store?.removeItem(STORAGE_KEY);
  } catch {
    /* nothing to clear */
  }
}
