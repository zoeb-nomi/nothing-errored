import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const web = join(__dirname, '..');
const dist = join(web, 'dist/game');
const src = join(web, 'public/game');

describe.skipIf(!existsSync(dist) || !existsSync(src))(
  'the built site carries the current game files',
  () => {
    test('every file in dist/game is byte-identical to public/game (run npm run build after a sync)', () => {
      const files = readdirSync(src);
      expect(files).toEqual(
        expect.arrayContaining(['cases.json', 'console.json', 'ghosts.json', 'player.db']),
      );
      for (const f of files)
        expect(readFileSync(join(dist, f)).equals(readFileSync(join(src, f))), f).toBe(true);
    });
    test('dist holds no answers: no plain answer or solution file is shipped', () => {
      expect(existsSync(join(web, 'dist/game/solutions'))).toBe(false);
      expect(readdirSync(join(web, 'dist/game')).some((f) => /solution/i.test(f))).toBe(false);
    });
  },
);
