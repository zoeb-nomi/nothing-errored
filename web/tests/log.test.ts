import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { findPaths, LOG } from '../scripts/log-check.mjs';
import { scrub } from '../scripts/scrub.mjs';

describe('run log hygiene', () => {
  test('the scrubber replaces home, tmp and repo paths', () => {
    const dirty =
      'at /Users/someone/Documents/x.ts and /home/ci/y and /private/tmp/claude-1/z and /var/folders/ab/cd/T/q';
    const clean = scrub(dirty);
    expect(findPaths(clean)).toEqual([]);
    expect(clean).toContain('<home>');
    expect(clean).toContain('<tmp>');
  });
  test('the committed log has no machine path', () => {
    if (!existsSync(LOG)) return;
    expect(findPaths(readFileSync(LOG, 'utf8'))).toEqual([]);
  });
});
