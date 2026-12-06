/**
 * Serves web/dist to a browser context without a server: every request to the fake origin is answered
 * from disk by request interception, and any request to another origin is recorded and aborted.
 * /game/* comes from public/game when it exists, else from fixtures/ (never shipped).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BrowserContext, Page } from 'playwright-core';

const here = dirname(fileURLToPath(import.meta.url));
export const webRoot = join(here, '..');
export const dist = join(webRoot, 'dist');
export const ORIGIN = 'https://nothing-errored.test';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.db': 'application/octet-stream',
  '.txt': 'text/plain',
};

export function chromiumPath(): string | undefined {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const base = join(homedir(), 'Library/Caches/ms-playwright');
  if (!existsSync(base)) return undefined;
  for (const d of readdirSync(base).filter((x) => x.startsWith('chromium_headless_shell'))) {
    const dir = join(base, d);
    for (const sub of readdirSync(dir).filter((x) => x.startsWith('chrome-'))) {
      const p = join(dir, sub, 'headless_shell');
      if (existsSync(p)) return p;
    }
  }
  return undefined;
}

export type GhostsMode = 'default' | 'fixture' | 'empty';

export interface Served {
  external: string[];
  consoleErrors: string[];
  pageErrors: string[];
}

export async function serve(context: BrowserContext, opts: { ghosts?: GhostsMode } = {}): Promise<Served> {
  const served: Served = { external: [], consoleErrors: [], pageErrors: [] };
  const mode = opts.ghosts ?? 'default';
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === 'data:' || url.protocol === 'blob:') return route.continue();
    if (url.origin !== ORIGIN) {
      served.external.push(route.request().url());
      return route.abort();
    }
    let path = decodeURIComponent(url.pathname);
    if (path === '/') path = '/index.html';
    let file: string;
    if (path.startsWith('/game/')) {
      const name = path.slice('/game/'.length);
      const real = join(webRoot, 'public/game', name);
      const fixture = join(webRoot, 'fixtures', name);
      if (name === 'ghosts.json' && mode === 'fixture') file = fixture;
      else if (name === 'ghosts.json' && mode === 'empty') file = join(webRoot, 'fixtures/ghosts-empty.json');
      else file = existsSync(real) ? real : fixture;
    } else file = normalize(join(dist, path));
    if (!file.startsWith(webRoot) || !existsSync(file))
      return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({
      status: 200,
      contentType: TYPES[extname(file)] ?? 'application/octet-stream',
      body: readFileSync(file),
    });
  });
  context.on('console', (m) => {
    if (m.type() === 'error') served.consoleErrors.push(m.text());
  });
  context.on('weberror', (e) => served.pageErrors.push(String(e.error())));
  return served;
}

export async function ready(page: Page): Promise<void> {
  await page.waitForSelector('html[data-ready="true"]', { timeout: 20000 });
}
