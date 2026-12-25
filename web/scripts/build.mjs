// Build wrapper: node scripts/build.mjs [--release]
//  1. copies THIRD_PARTY_NOTICES.md to public/THIRD_PARTY_NOTICES.txt (generated, git-ignored)
//  2. with --release, fails loudly if REPO_URL or SITE_URL in src/config.ts is still a placeholder
//  3. tsc --noEmit (strict), then vite build
import { execFileSync } from 'node:child_process';
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate, OUTPUT } from './notices.mjs';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const release = process.argv.includes('--release');

if (release) {
  const cfg = readFileSync(join(web, 'src/config.ts'), 'utf8');
  const left = ['REPO_URL', 'SITE_URL'].filter((k) =>
    new RegExp(`export const ${k} = '[^']*\\{\\{`).test(cfg),
  );
  if (left.length) {
    console.error(
      `\nRELEASE BUILD REFUSED: ${left.join(' and ')} in web/src/config.ts still hold a {{placeholder}}.`,
    );
    console.error('Set the real address(es), then run: npm run build -- --release\n');
    process.exit(1);
  }
}
const run = (bin, args) =>
  execFileSync(join(web, 'node_modules/.bin', bin), args, { cwd: web, stdio: 'inherit' });
run('tsc', ['--noEmit']);
run('vite', ['build']);
// The notices come from what this build bundled; write them next to the repository docs and into the built site.
writeFileSync(OUTPUT, generate());
copyFileSync(OUTPUT, join(web, 'dist/THIRD_PARTY_NOTICES.txt'));
copyFileSync(OUTPUT, join(web, 'public/THIRD_PARTY_NOTICES.txt'));
// The build must ship the game files that are in public/game now (a stale dist once shipped an old ghosts.json).
for (const f of readdirSync(join(web, 'public/game'))) {
  if (!readFileSync(join(web, 'public/game', f)).equals(readFileSync(join(web, 'dist/game', f)))) {
    console.error(`dist/game/${f} differs from public/game/${f}`);
    process.exit(1);
  }
}
console.log(
  release ? 'release build ok' : 'build ok (placeholders allowed; use --release for a public build)',
);
