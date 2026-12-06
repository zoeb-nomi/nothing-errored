import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = dirname(fileURLToPath(import.meta.url));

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

export default defineConfig({
  base: './',
  plugins: [fixtureFallback()],
  build: { target: 'es2022', sourcemap: false, assetsInlineLimit: 0 },
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'] },
});
