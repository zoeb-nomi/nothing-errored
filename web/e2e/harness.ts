/**
 * Serves web/dist to a browser context without a server: every request to the fake origin is answered
 * from disk by request interception, and any request to another origin is recorded and aborted.
 * /game/* comes from public/game when it exists, else from fixtures/ (never shipped).
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Browser, type BrowserContext, chromium, type Page } from 'playwright-core';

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

/**
 * The browser to launch. An override wins: CHROME_PATH or PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH. Otherwise Playwright's own
 * resolution (what `npx playwright install chromium` provides). No machine- or OS-specific path lives in this repository.
 */
export function chromiumPath(): string | undefined {
  const override = process.env.CHROME_PATH || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  if (override) {
    if (!existsSync(override))
      throw new Error(
        `The browser set in CHROME_PATH or PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH does not exist: ${override}`,
      );
    return override;
  }
  return undefined;
}

export const NO_BROWSER =
  'No Chromium found for Playwright: run `npx playwright install chromium` (npm run setup:browsers).';

/** Launches Chromium with the resolution above, or stops with one clear line. */
export async function launchBrowser(): Promise<Browser> {
  try {
    return await chromium.launch({ executablePath: chromiumPath() });
  } catch (e) {
    const msg = String((e as Error).message ?? e);
    if (
      /Executable doesn't exist|browserType\.launch: Failed to launch|install/i.test(msg) &&
      !chromiumPath()
    ) {
      console.error(NO_BROWSER);
      process.exit(1);
    }
    throw e;
  }
}

export type GhostsMode = 'default' | 'fixture' | 'empty' | 'partial';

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
      else if (name === 'ghosts.json' && mode === 'partial')
        file = join(webRoot, 'fixtures/ghosts-partial.json');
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
