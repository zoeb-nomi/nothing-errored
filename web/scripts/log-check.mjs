// Fails if the run log holds a machine path. Run: npm run log:check
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORBIDDEN } from './scrub.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const LOG = join(here, '..', '..', 'runs', '2026-12-06', 'tests-web.txt');

export function findPaths(text) {
  return FORBIDDEN.filter((f) => text.includes(f));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (!existsSync(LOG)) {
    console.error(`log:check: ${LOG.split('/').slice(-3).join('/')} does not exist`);
    process.exit(1);
  }
  const bad = findPaths(readFileSync(LOG, 'utf8'));
  if (bad.length) {
    console.error(
      `log:check FAILED: runs/2026-12-06/tests-web.txt contains ${bad.map((b) => `"${b}"`).join(', ')}. Regenerate it with: npm run log:write`,
    );
    process.exit(1);
  }
  console.log('log:check ok: no machine paths in runs/2026-12-06/tests-web.txt');
}
