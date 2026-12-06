import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import type { CasesFile } from '../src/data';

const here = dirname(fileURLToPath(import.meta.url));
const pub = join(here, '../public/game/cases.json');
const file = existsSync(pub) ? pub : join(here, '../fixtures/cases.json');
const cases = JSON.parse(readFileSync(file, 'utf8')) as CasesFile;

describe('case text voice, including counts_as', () => {
  test('every case has a non-empty counts_as and a question', () => {
    expect(cases.cases.length).toBe(4);
    for (const c of cases.cases) {
      expect(c.counts_as.trim(), c.id).not.toBe('');
      expect(c.question.trim(), c.id).not.toBe('');
    }
  });
  test('no em or en dashes, no exclamation marks, no emoji, no double spaces', () => {
    for (const c of cases.cases) {
      for (const s of [
        c.title,
        c.story,
        c.question,
        c.counts_as,
        c.debrief,
        c.hints[0] ?? '',
        c.hints[1] ?? '',
      ]) {
        expect(s).not.toMatch(/[–—]/);
        expect(s).not.toContain('!');
        expect(s).not.toMatch(/\p{Extended_Pictographic}/u);
        expect(s).not.toContain('  ');
      }
    }
  });
});
