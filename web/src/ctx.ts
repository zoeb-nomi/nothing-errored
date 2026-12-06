import type { GameData } from './data';
import type { GameDb } from './db';
import type { Progress, Route } from './state';

export interface Session {
  /** Queries run in this visit, newest first, per case. */
  history: Map<string, string[]>;
  /** The editor text per case, kept when you leave and come back. */
  drafts: Map<string, string>;
  /** The last query per case that ran without an error. */
  lastOk: Map<string, string>;
}

export interface Ctx {
  game: GameData;
  db: GameDb;
  session: Session;
  progress(): Progress;
  update(fn: (p: Progress) => Progress): void;
  reset(): void;
  go(r: Route): void;
}

export interface View {
  el: HTMLElement;
  /** Element that takes focus after navigation. */
  focus?: HTMLElement;
  destroy?: () => void;
}
