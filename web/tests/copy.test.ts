import { describe, expect, test } from 'vitest';
import { copy } from '../src/copy';

function strings(o: unknown, out: string[] = []): string[] {
  if (typeof o === 'string') out.push(o);
  else if (typeof o === 'function') {
    try {
      const r = (o as (...a: never[]) => unknown)(...([3, 3, 3] as never[]));
      if (typeof r === 'string') out.push(r);
    } catch {
      /* needs other arguments */
    }
  } else if (o && typeof o === 'object') for (const v of Object.values(o)) strings(v, out);
  return out;
}

describe('house voice', () => {
  const all = strings(copy);
  test('has strings', () => expect(all.length).toBeGreaterThan(80));
  test('no em or en dashes, no exclamation marks', () => {
    for (const s of all) {
      expect(s, s).not.toMatch(/[–—]/);
      expect(s, s).not.toContain('!');
    }
  });
  test('no emoji', () => {
    for (const s of all) expect(s, s).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});
