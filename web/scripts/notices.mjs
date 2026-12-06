// Generates ../THIRD_PARTY_NOTICES.md from the build itself, so it lists what ships and nothing else.
//  - code: the node_modules packages whose modules are in the built bundles (recorded by the Vite plugin in
//    vite.config.ts into .build/modules.json on every build: main page and worker);
//  - fonts: the @fontsource packages that the files in public/fonts come from (matched by file name);
//  - SQLite: named when sql.js is in the bundle (it is compiled into sql.js's wasm).
// Versions, licences and licence texts are read from node_modules and package-lock.json. Nothing here is a hard-coded list.
// Run: node scripts/notices.mjs (after a build)   or import generate() / shippedPackages().
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, '..');
export const OUTPUT = join(web, '../THIRD_PARTY_NOTICES.md');
export const MODULES = join(web, '.build/modules.json');

const readJson = (f) => JSON.parse(readFileSync(f, 'utf8'));

/** The packages in the built page: bundled code plus the font packages whose files are served. */
export function shippedPackages() {
  if (!existsSync(MODULES)) throw new Error('web/.build/modules.json is missing: run `npm run build` first');
  const lock = readJson(join(web, 'package-lock.json'));
  const found = new Map();
  const add = (name, dir, kind) => {
    const entry = lock.packages[dir.replace(/\\/g, '/')] ?? lock.packages[`node_modules/${name}`];
    const full = join(web, dir);
    found.set(name, {
      name,
      dir: full,
      kind,
      version: entry?.version ?? readJson(join(full, 'package.json')).version,
      license: entry?.license ?? readJson(join(full, 'package.json')).license ?? 'see licence text',
    });
  };
  for (const p of readJson(MODULES).packages) add(p.name, p.dir, 'code');
  const fontFiles = new Set(readdirSync(join(web, 'public/fonts')).filter((f) => /\.woff2?$/.test(f)));
  const fontsource = join(web, 'node_modules/@fontsource');
  if (existsSync(fontsource)) {
    for (const d of readdirSync(fontsource)) {
      const files = join(fontsource, d, 'files');
      if (existsSync(files) && readdirSync(files).some((f) => fontFiles.has(f)))
        add(`@fontsource/${d}`, `node_modules/@fontsource/${d}`, 'font');
    }
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function licenceFile(dir) {
  if (!existsSync(dir)) throw new Error(`missing ${dir}: run npm ci first`);
  const f = readdirSync(dir).find((x) => /^(licen[sc]e|copying)/i.test(x));
  if (!f) return null;
  let text = readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n');
  // A package's own licence file can append the licences of its build-time dependencies (vite does); those do not ship.
  const cut = text.search(/^# Licenses of bundled dependencies/im);
  if (cut > 0) text = text.slice(0, cut);
  return text.trim();
}

function copyrightOf(text, dir) {
  const m = text?.match(/^\s*(?:Copyright|\(c\)).*$/im);
  if (m) return m[0].trim().replace(/\s+[\w[\],-]+\.ttf:.*$/, '');
  const p = readJson(join(dir, 'package.json'));
  const a = typeof p.author === 'string' ? p.author : p.author?.name;
  return a ? `Copyright (c) ${a}` : 'Copyright: see the licence text';
}

export function generate() {
  const pkgs = shippedPackages().map((p) => {
    const text = licenceFile(p.dir);
    return { ...p, text, copyright: copyrightOf(text, p.dir) };
  });
  const groups = new Map();
  for (const p of pkgs) {
    const k = `${p.license}\n${p.text}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  }
  const out = ['# Third-party notices', ''];
  out.push(
    'These are the third-party packages whose code or files are in the built page. The list is derived from the build (the modules Rollup bundled, and the font files served), not from package.json, by `web/scripts/notices.mjs`; do not edit it by hand.',
    '',
  );
  out.push(
    '## Packages',
    '',
    '| package | version | licence | copyright | in the page as |',
    '|---|---|---|---|---|',
  );
  for (const p of pkgs)
    out.push(
      `| ${p.name} | ${p.version} | ${p.license} | ${p.copyright.replace(/\|/g, '/')} | ${p.kind === 'font' ? 'font files' : 'bundled code'} |`,
    );
  if (pkgs.some((p) => p.name === 'sql.js')) {
    out.push('', '## SQLite', '');
    out.push(
      'The database engine inside sql.js is SQLite, compiled to WebAssembly with Emscripten (MIT licence). SQLite is in the public domain (https://sqlite.org/copyright.html). The sql.js licence, below, covers the JavaScript wrapper and build.',
    );
  }
  if (pkgs.some((p) => p.kind === 'font')) {
    out.push('', '## Fonts', '');
    out.push(
      'The font files are served from `/fonts/` with their licence texts. The fonts are licensed under the SIL Open Font License 1.1; the text is repeated below.',
    );
  }
  out.push('', '## Licence texts', '');
  for (const [, members] of [...groups.entries()].sort((a, b) => a[1][0].name.localeCompare(b[1][0].name))) {
    out.push(`### ${members[0].license}`, '');
    out.push(`Applies to: ${members.map((m) => `${m.name} ${m.version}`).join(', ')}.`, '');
    for (const m of members) out.push(`- ${m.name}: ${m.copyright}`);
    out.push(
      '',
      '```text',
      members[0].text ?? '(no licence file in the package; see the package metadata)',
      '```',
      '',
    );
  }
  return `${out.join('\n').trimEnd()}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(OUTPUT, generate());
  console.log(`wrote ${OUTPUT.split('/').slice(-2).join('/')}`);
}
