/** Writes the README screenshots to ../docs/screenshots. Run after `npm run build`: node e2e/shots.ts */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launchBrowser, ORIGIN, ready, serve, webRoot } from './harness.ts';

const out = join(webRoot, '../docs/screenshots');
mkdirSync(out, { recursive: true });
const browser = await launchBrowser();

const sizes = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
} as const;

const done = (hints: number) => ({ status: 'solved', submissions: 1, hints, solvedOn: 1, gaveUp: false });
const finished = JSON.stringify({
  v: 1,
  coldDone: true,
  cases: {
    c1: done(0),
    c2: done(2),
    c3: { status: 'missed', submissions: 3, hints: 3, solvedOn: null, gaveUp: false },
    c4: done(1),
  },
});

for (const [name, viewport] of Object.entries(sizes)) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: name === 'phone' ? 2 : 1 });
  await serve(ctx, { ghosts: 'default' });
  const page = await ctx.newPage();
  await page.goto(`${ORIGIN}/`);
  await ready(page);
  await page.screenshot({ path: join(out, `cold-open-before-${name}.png`) });
  await page.click('[data-testid=cold-run]');
  await page.waitForSelector('[data-testid=count]');
  await page.waitForTimeout(1900);
  await page.screenshot({ path: join(out, `cold-open-${name}.png`), fullPage: true });

  await page.click('[data-testid=start-case]');
  await page.waitForSelector('.case-grid');
  await page.screenshot({ path: join(out, `case-before-${name}.png`), fullPage: true });
  await page.click('[data-testid=next-hint]');
  await page.click('[data-testid=next-hint]');
  await page.click('[data-testid=next-hint]');
  await page.click('[data-testid=hint-run]');
  await page.waitForSelector('.rtable');
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, `case-after-${name}.png`), fullPage: true });
  await ctx.close();

  const ctx2 = await browser.newContext({ viewport, deviceScaleFactor: name === 'phone' ? 2 : 1 });
  await serve(ctx2, { ghosts: 'default' });
  await ctx2.addInitScript((v) => localStorage.setItem('nothing-errored:progress:v1', v), finished);
  const p2 = await ctx2.newPage();
  await p2.goto(`${ORIGIN}/#cases`);
  await ready(p2);
  await p2.screenshot({ path: join(out, `case-list-${name}.png`), fullPage: name === 'phone' });
  await p2.goto(`${ORIGIN}/#c3/reveal`);
  await p2.waitForSelector('.reveal');
  await p2.screenshot({ path: join(out, `reveal-${name}.png`), fullPage: true });
  await p2.goto(`${ORIGIN}/#audit`);
  await p2.waitForSelector('.audit');
  await p2.waitForTimeout(1300);
  await p2.screenshot({ path: join(out, `audit-${name}.png`), fullPage: true });
  await p2.goto(`${ORIGIN}/#card`);
  await p2.waitForSelector('.cardview');
  await p2.waitForTimeout(600);
  await p2.screenshot({ path: join(out, `result-card-${name}.png`), fullPage: true });
  await ctx2.close();
}

// The two image exports of the card, drawn by the page itself.
const ctx3 = await browser.newContext({ viewport: sizes.desktop, acceptDownloads: true });
await serve(ctx3, { ghosts: 'default' });
await ctx3.addInitScript((v) => localStorage.setItem('nothing-errored:progress:v1', v), finished);
const p3 = await ctx3.newPage();
await p3.goto(`${ORIGIN}/#card`);
await p3.waitForSelector('.cardview');
await p3.waitForTimeout(600);
for (const f of ['wide', 'tall']) {
  await p3.click(`[data-format=${f}]`);
  await p3.waitForTimeout(500);
  const [dl] = await Promise.all([p3.waitForEvent('download'), p3.click('[data-testid=save]')]);
  await dl.saveAs(join(out, `card-export-${f}.png`));
}
// Reveal with no recorded runs, and with a fixture where a cell is 3 of 5 and a run is broken.
const ctx4 = await browser.newContext({ viewport: sizes.desktop });
await serve(ctx4, { ghosts: 'empty' });
await ctx4.addInitScript((v) => localStorage.setItem('nothing-errored:progress:v1', v), finished);
const p4 = await ctx4.newPage();
await p4.goto(`${ORIGIN}/#c1/reveal`);
await p4.waitForSelector('.reveal');
await p4.screenshot({ path: join(out, 'reveal-no-runs-desktop.png'), fullPage: true });
const ctx5 = await browser.newContext({ viewport: sizes.desktop });
await serve(ctx5, { ghosts: 'partial' });
await ctx5.addInitScript((v) => localStorage.setItem('nothing-errored:progress:v1', v), finished);
const p5 = await ctx5.newPage();
await p5.goto(`${ORIGIN}/#c1/reveal`);
await p5.waitForSelector('.reveal');
await p5.screenshot({ path: join(out, 'reveal-fixture-3-of-5-desktop.png'), fullPage: true });
await browser.close();
console.log('screenshots written');
