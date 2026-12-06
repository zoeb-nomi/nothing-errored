// Removes machine paths from text that is written to a committed log. Used by write-log.mjs and checked by log-check.mjs.
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
/** The repository root is the parent of web/. */
export const repoRoot = join(here, '..', '..');

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function scrub(text) {
  let t = text;
  const pairs = [
    [repoRoot, '<repo>'],
    [homedir(), '<home>'],
    [tmpdir(), '<tmp>'],
    [process.env.TMPDIR ?? '', '<tmp>'],
  ].filter(([from]) => from && from.length > 3);
  for (const [from, to] of pairs.sort((a, b) => b[0].length - a[0].length))
    t = t.replace(new RegExp(esc(from.replace(/\/$/, '')), 'g'), to);
  // anything left that still looks like an absolute machine path
  t = t.replace(/\/private\/var\/folders\/[^\s'")\]]*/g, '<tmp>');
  t = t.replace(/\/var\/folders\/[^\s'")\]]*/g, '<tmp>');
  t = t.replace(/\/private\/tmp\/[^\s'")\]]*/g, '<tmp>');
  t = t.replace(/\/Users\/[^\s'")\]]*/g, '<home>');
  t = t.replace(/\/home\/[^\s'")\]]*/g, '<home>');
  return t;
}

export const FORBIDDEN = ['/Users/', '/home/', '/private/', '/var/folders', '10_AIPM', 'HQ/'];
