// Regenerates ../runs/2026-12-06/tests-web.txt: npm run check, then N more e2e runs, then the bundle size.
// Everything is scrubbed of machine paths before it is written. Usage: node scripts/write-log.mjs [extraE2eRuns=3]
// Needs a Chromium (npm run setup:browsers).
import { spawnSync } from 'node:child_process';
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findPaths, LOG } from './log-check.mjs';
import { scrub } from './scrub.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const extra = Number(process.argv[2] ?? 3);
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { cwd: web, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return `${r.stdout ?? ''}${r.stderr ?? ''}`.replace(/\n{2,}/g, '\n').trimEnd();
};
const walk = (d) =>
  readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));

writeFileSync(LOG, 'regenerating\n'); // the check below includes a test that reads this file
const out = [
  `tests-web.txt, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC, node ${process.version}`,
  '',
];
out.push('== npm run check (lint, build, vitest, e2e)', run('npm', ['run', 'check']), '');
out.push(`== e2e suite, ${extra} more consecutive runs`);
for (let i = 1; i <= extra; i++) {
  const t = run('npx', ['playwright', 'test', '--config', 'e2e/playwright.config.ts']);
  out.push(
    `run ${i}: ${(t.match(/^\s+\d+ (passed|failed|skipped).*$/gm) ?? []).map((x) => x.trim()).join(' ')}`,
  );
}
const bytes = walk(join(web, 'dist')).reduce((a, f) => a + statSync(f).size, 0);
out.push('', '== bundle', `dist total bytes: ${bytes}`);
const text = scrub(out.join('\n'));
writeFileSync(LOG, `${text}\n`);
const bad = findPaths(text);
if (bad.length) {
  console.error(`machine path left in the log: ${bad.join(', ')}`);
  process.exit(1);
}
console.log('wrote runs/2026-12-06/tests-web.txt');
