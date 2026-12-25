import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { SITE_URL, siteIsSet } from './src/config.ts';

const root = dirname(fileURLToPath(import.meta.url));

/**
 * Records which node_modules packages end up in the built bundles (main page and worker), so the third-party notices
 * list exactly what ships. Writes web/.build/modules.json after every build.
 */
const seenPackages = new Map<string, string>();
function recordModules() {
  return {
    name: 'record-modules',
    generateBundle(
      _o: unknown,
      bundle: Record<string, { type: string; modules?: Record<string, { renderedLength?: number }> }>,
    ) {
      for (const f of Object.values(bundle)) {
        if (f.type !== 'chunk' || !f.modules) continue;
        for (const [raw, info] of Object.entries(f.modules)) {
          if (info.renderedLength === 0) continue; // tree-shaken away: not in the shipped code
          const id = raw.replace(/\\/g, '/');
          if (id.startsWith('\0vite/') || id.includes('/node_modules/vite/')) {
            seenPackages.set('vite', join(root, 'node_modules/vite'));
            continue;
          }
          const at = id.lastIndexOf('/node_modules/');
          if (at < 0) continue;
          const m = /^((?:@[^/]+\/)?[^/]+)/.exec(id.slice(at + '/node_modules/'.length));
          if (m?.[1]) seenPackages.set(m[1], id.slice(0, at + '/node_modules/'.length) + m[1]);
        }
      }
      mkdirSync(join(root, '.build'), { recursive: true });
      const packages = [...seenPackages.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, dir]) => ({ name, dir: relative(root, dir) }));
      writeFileSync(join(root, '.build/modules.json'), `${JSON.stringify({ packages }, null, 2)}\n`);
    },
  };
}

/** Dev only: when web/public/game has no real files yet, serve fixtures/ under /game/. Never used by `build`. */
function fixtureFallback() {
  return {
    name: 'fixture-fallback',
    configureServer(server: {
      middlewares: {
        use: (
          fn: (
            req: { url?: string },
            res: { setHeader: (k: string, v: string) => void; end: (b: Buffer) => void; statusCode: number },
            next: () => void,
          ) => void,
        ) => void;
      };
    }) {
      server.middlewares.use((req, res, next) => {
        const m = /^\/game\/([\w.-]+)$/.exec(req.url?.split('?')[0] ?? '');
        if (!m) return next();
        const real = join(root, 'public/game', m[1]!);
        const fixture = join(root, 'fixtures', m[1]!);
        if (!existsSync(real) && existsSync(fixture)) {
          res.statusCode = 200;
          res.end(readFileSync(fixture));
          return;
        }
        next();
      });
    },
  };
}

const TITLE = 'Nothing Errored: a SQL mystery over AI agent logs';
const DESCRIPTION =
  'Every light is green. The agent still did something it should not have. A SQL mystery over synthetic agent logs, played in the browser.';

/** Open Graph and Twitter card tags. Absolute URLs only once SITE_URL is set; until then the image path is relative. */
function shareTags() {
  return {
    name: 'share-tags',
    transformIndexHtml(html: string) {
      const base = siteIsSet() ? `${SITE_URL.replace(/\/$/, '')}/` : '';
      const tags = [
        ['property', 'og:type', 'website'],
        ['property', 'og:title', 'Nothing Errored'],
        ['property', 'og:description', 'Every light is green. Find what went wrong in the logs.'],
        ['property', 'og:image', `${base}og.png`],
        ['property', 'og:image:width', '1200'],
        ['property', 'og:image:height', '630'],
        ['property', 'og:image:alt', 'Nothing Errored. Every light is green.'],
        ['name', 'twitter:card', 'summary_large_image'],
        ['name', 'twitter:title', TITLE],
        ['name', 'twitter:description', DESCRIPTION],
        ['name', 'twitter:image', `${base}og.png`],
        ...(base ? [['property', 'og:url', base]] : []),
      ];
      const out = tags.map(([k, n, c]) => `<meta ${k}="${n}" content="${c}" />`);
      if (base) out.push(`<link rel="canonical" href="${base}" />`);
      return html.replace('<!--share-tags-->', out.join('\n    '));
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [fixtureFallback(), shareTags(), recordModules()],
  build: { target: 'es2022', sourcemap: false, assetsInlineLimit: 0 },
  worker: { format: 'es', plugins: () => [recordModules()] },
  test: { include: ['tests/**/*.test.ts'] },
});
