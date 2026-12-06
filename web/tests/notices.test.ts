import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { generate, MODULES, OUTPUT, shippedPackages } from '../scripts/notices.mjs';

const built = existsSync(MODULES);
const web = join(__dirname, '..');

/** Package names in the notices file's table. */
const listed = (md: string): string[] =>
  [...md.matchAll(/^\| (\S+) \| \d+\.\d+\.\d+[^|]* \|/gm)].map((m) => m[1] as string).sort();

describe.skipIf(!built)('third-party notices match the build', () => {
  const md = readFileSync(OUTPUT, 'utf8');
  const graph: string[] = JSON.parse(readFileSync(MODULES, 'utf8')).packages.map(
    (p: { name: string }) => p.name,
  );

  test('../THIRD_PARTY_NOTICES.md is what the build would write (run npm run build)', () => {
    expect(md).toBe(generate());
  });
  test('every package in the build graph is listed, and every listed package is in the graph or is a font served from public/fonts', () => {
    const fontFiles = new Set(readdirSync(join(web, 'public/fonts')).filter((f) => /\.woff2?$/.test(f)));
    const fontPackages = readdirSync(join(web, 'node_modules/@fontsource'))
      .filter((d) =>
        readdirSync(join(web, 'node_modules/@fontsource', d, 'files')).some((f) => fontFiles.has(f)),
      )
      .map((d) => `@fontsource/${d}`);
    expect(listed(md)).toEqual([...new Set([...graph, ...fontPackages])].sort());
  });
  test('a package that is only build tooling is not listed', () => {
    const names = listed(md);
    for (const tool of [
      '@jridgewell/',
      '@rollup/',
      '@vitest/',
      'chokidar',
      'connect',
      'cors',
      'http-proxy',
      'esbuild',
      'rolldown',
      'postcss',
      'ws',
      'typescript',
      'playwright',
      'axe-core',
      '@biomejs/',
    ]) {
      expect(
        names.filter((n) => n.startsWith(tool)),
        tool,
      ).toEqual([]);
    }
    expect(md).not.toMatch(/@jridgewell|chokidar|http-proxy|Licenses of bundled dependencies/);
  });
  test('the notices name SQLite, the fonts, and carry each distinct licence text once', () => {
    expect(md).toContain('## SQLite');
    expect(md).toContain('SIL OPEN FONT LICENSE');
    const texts = shippedPackages().length;
    expect(texts).toBeGreaterThan(10);
    expect(md.match(/^### /gm)?.length).toBeLessThan(texts);
  });
  test('the shipped js really contains sql.js and CodeMirror', () => {
    const js = readdirSync(join(web, 'dist/assets'))
      .filter((f) => f.endsWith('.js'))
      .map((f) => readFileSync(join(web, 'dist/assets', f), 'utf8'))
      .join('\n');
    // sql.js, CodeMirror and Lezer leave recognisable identifiers in the output
    expect(js).toContain('SQLITE_');
    expect(js).toContain('cm-editor');
  });
});
