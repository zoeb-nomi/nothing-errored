import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { ORIGIN, ready, type Served, serve, webRoot } from './harness.ts';

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const gameDir = join(webRoot, '../game');
const realGame = existsSync(join(webRoot, 'public/game/cases.json'));
const read = (f: string): unknown =>
  JSON.parse(
    readFileSync(join(realGame ? join(webRoot, 'public/game') : join(webRoot, 'fixtures'), f), 'utf8'),
  );
interface CasesFile {
  cases: { id: string; title: string; question: string; counts_as: string; hints: string[] }[];
  cold_open: { expected_count: number };
}
const cases = read('cases.json') as CasesFile;
const tiles = read('console.json') as { label: string; value: number | string }[];

/** Plain answers: read at test time from the core's solutions folder, never bundled. Fixtures stand in only when it is absent. */
function answers(): Record<string, string> {
  const sol = join(gameDir, 'solutions/solutions.json');
  if (existsSync(sol)) {
    const o = JSON.parse(readFileSync(sol, 'utf8')) as Record<string, { plain_answer: string }>;
    return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.plain_answer]));
  }
  return JSON.parse(readFileSync(join(webRoot, 'fixtures/solutions/answers.json'), 'utf8')) as Record<
    string,
    string
  >;
}

async function axe(page: Page, label: string): Promise<void> {
  await page.evaluate(axeSource);
  const res = await page.evaluate(async () => {
    // biome-ignore lint/suspicious/noExplicitAny: axe is injected at run time
    const r = await (window as any).axe.run(document, { resultTypes: ['violations'] });
    // biome-ignore lint/suspicious/noExplicitAny: axe result shape
    return r.violations.map((v: any) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.slice(0, 3).map((n: { html: string }) => n.html.slice(0, 120)),
    }));
  });
  const bad = res.filter((v: { impact: string }) => v.impact === 'serious' || v.impact === 'critical');
  console.log(
    `axe ${label}: ${res.length} violations, ${bad.length} serious or critical${res.length ? ` ${JSON.stringify(res)}` : ''}`,
  );
  expect(bad, `axe ${label}`).toEqual([]);
}

let served: Served;
test.beforeEach(async ({ context }) => {
  served = await serve(context, { ghosts: 'fixture' });
});
test.afterEach(() => {
  expect(served.external, 'requests that left the fake origin').toEqual([]);
  expect(served.consoleErrors, 'console errors').toEqual([]);
  expect(served.pageErrors, 'page errors').toEqual([]);
});

async function submitAnswer(page: Page, text: string): Promise<void> {
  await page.getByTestId('answer').fill(text);
  await page.getByTestId('submit').click();
}

test('cold open: console tiles, run, count, start case 1', async ({ page }) => {
  await page.goto(`${ORIGIN}/`);
  await ready(page);
  await expect(page.locator('.tile')).toHaveCount(tiles.length);
  for (const t of tiles) await expect(page.locator('.console')).toContainText(t.label);
  await expect(page.locator('.agent blockquote')).toContainText(/checks/i);
  await expect(page.locator('.cm-content')).toContainText('SELECT');
  await axe(page, 'cold open');
  await page.getByTestId('cold-run').click();
  await expect(page.getByTestId('count')).toHaveText(String(cases.cold_open.expected_count));
  await axe(page, 'cold open after run');
  await page.getByTestId('start-case').click();
  await expect(page).toHaveURL(/#c1$/);
  await expect(page.locator('h1')).toHaveText(cases.cases[0]!.title);
});

test('case 1: hints, run the last hint, submit the answer, reveal, reload keeps progress', async ({
  page,
}) => {
  await page.goto(`${ORIGIN}/#c1`);
  await ready(page);
  await expect(page.locator('.schema-grid .tbl')).not.toHaveCount(0);
  await expect(page.locator('.q-text')).toHaveText(cases.cases[0]!.question);
  await expect(page.getByTestId('counts-as')).toBeVisible();
  await expect(page.getByTestId('counts-as')).toHaveText(cases.cases[0]!.counts_as);
  const sizes = await page.evaluate(() => {
    const px = (s: string) => parseFloat(getComputedStyle(document.querySelector(s) as Element).fontSize);
    return [px('.q-text'), px('[data-testid=counts-as]')];
  });
  expect(sizes[1]).toBeLessThan(sizes[0]!);
  for (let i = 1; i <= 3; i++) {
    await page.getByTestId('next-hint').click();
    await expect(page.locator('.hint')).toHaveCount(i);
  }
  await page.getByTestId('hint-run').click();
  await expect(page.locator('.rtable')).toBeVisible();
  await expect(page.locator('.rtable tbody tr')).not.toHaveCount(0);
  await expect(page.locator('.result-status')).toContainText(/rows?/);
  await axe(page, 'case view');

  await submitAnswer(page, 'not an id');
  await expect(page.getByTestId('msg')).toContainText('Not correct. 2 submissions left.');
  await submitAnswer(page, answers().c1!);
  await expect(page.getByTestId('verdict')).toContainText('Solved');
  await expect(page.getByTestId('verdict')).toContainText('3 hints used');
  await page.getByTestId('to-reveal').click();
  await expect(page).toHaveURL(/#c1\/reveal$/);
  await expect(page.locator('.models')).toContainText('Claude models in Claude Code, 5 runs per case');
  await expect(page.locator('.mcard')).toHaveCount(3);
  await expect(page.locator('.mcard').first()).toContainText('of 5 runs');
  await axe(page, 'reveal');

  await page.reload();
  await ready(page);
  await expect(page).toHaveURL(/#c1\/reveal$/);
  await page.goto(`${ORIGIN}/#cases`);
  await expect(page.getByTestId('row-c1')).toContainText('Solved with 3 hints');
  await page.goto(`${ORIGIN}/#c1`);
  await expect(page.getByTestId('verdict')).toContainText('Solved');
});

test('three wrong submissions end the case, the answer stays hidden, the reveal opens', async ({ page }) => {
  await page.goto(`${ORIGIN}/#c2`);
  await ready(page);
  for (let i = 0; i < 3; i++) await submitAnswer(page, `wrong${i}`);
  await expect(page.getByTestId('verdict')).toContainText('Not solved');
  await page.getByTestId('to-reveal').click();
  await expect(page.locator('.reveal')).toContainText('Not solved');
});

test('reveal handles a file with no recorded runs', async ({ context, page }) => {
  await context.unroute('**/*');
  served = await serve(context, { ghosts: 'empty' });
  await page.goto(`${ORIGIN}/#c1`);
  await ready(page);
  await page.getByTestId('give-up').click();
  await page.getByTestId('give-up-yes').click();
  await page.getByTestId('to-reveal').click();
  await expect(page.locator('.norun')).toContainText('No recorded runs yet.');
  await expect(page.locator('.models')).toContainText('Claude models in Claude Code, 5 runs per case');
});

test('the reveal and the card cannot be typed into early', async ({ page }) => {
  await page.goto(`${ORIGIN}/#card`);
  await ready(page);
  await expect(page).toHaveURL(/#cases$/);
  await page.goto(`${ORIGIN}/#c3/reveal`);
  await expect(page).toHaveURL(/#c3$/);
});

test('play all four cases, then the result card: text, image, reset', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN });
  const a = answers();
  await page.goto(`${ORIGIN}/#c1`);
  await ready(page);
  for (const c of cases.cases) {
    await page.goto(`${ORIGIN}/#${c.id}`);
    await submitAnswer(page, a[c.id]!);
    await expect(page.getByTestId('verdict')).toContainText('Solved');
  }
  await page.goto(`${ORIGIN}/#cases`);
  await page.getByTestId('to-card').click();
  await expect(page).toHaveURL(/#card$/);
  await expect(page.locator('h1')).toHaveText('Your result');
  await expect(page.locator('.lede')).toContainText('4 of 4 cases solved');
  await axe(page, 'result card');
  await page.getByTestId('copy').click();
  await expect(page.getByTestId('card-msg')).toHaveText('Copied.');
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toContain('I solved 4 of 4 cases (4 without hints).');
  expect(clip).toContain('Claude models in Claude Code, 5 runs per case');
  for (const f of ['wide', 'tall'] as const) {
    await page.locator(`[data-format=${f}]`).click();
    const size = f === 'wide' ? [1200, 675] : [1080, 1350];
    await expect
      .poll(() => page.getByTestId('card-canvas').evaluate((c: HTMLCanvasElement) => [c.width, c.height]))
      .toEqual(size);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save').click()]);
    expect(dl.suggestedFilename()).toBe(`nothing-errored-${f}.png`);
  }
  await page.getByRole('link', { name: 'Back to the top' }).click();
  await expect(page).toHaveURL(/#start$/);
  await page.goto(`${ORIGIN}/#cases`);
  await page.getByRole('button', { name: 'Reset my progress' }).click();
  await page.getByRole('button', { name: 'Yes, clear it' }).click();
  await expect(page).toHaveURL(/#start$/);
  expect(await page.evaluate(() => localStorage.getItem('nothing-errored:progress:v1'))).toBeNull();
});

test('keyboard: skip link, tab order reaches Run, Cmd or Ctrl+Enter runs', async ({ page, isMobile }) => {
  test.skip(!!isMobile, 'desktop keyboard path');
  await page.goto(`${ORIGIN}/#c1`);
  await ready(page);
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip')).toBeFocused();
  await page.locator('.cm-content').click();
  await page.keyboard.type('SELECT 7 AS seven');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(page.locator('.rtable td').first()).toHaveText('7');
});

test('no horizontal overflow and no text under 11px', async ({ page }) => {
  for (const hash of ['#start', '#cases', '#c1', '#about']) {
    await page.goto(`${ORIGIN}/${hash}`);
    await ready(page);
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(over, `${hash} overflow`).toBeLessThanOrEqual(0);
    const small = await page.evaluate(() => {
      const bad: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>('body *')) {
        if (
          !el.childNodes.length ||
          ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())
        )
          continue;
        const fs = Number.parseFloat(getComputedStyle(el).fontSize);
        if (fs < 11) bad.push(`${el.tagName}.${el.className} ${fs}`);
      }
      return bad;
    });
    expect(small, `${hash} small text`).toEqual([]);
  }
});

test('the cold open is interactive quickly (time from navigation to ready, interception, no network)', async ({
  page,
}) => {
  const t0 = Date.now();
  await page.goto(`${ORIGIN}/`);
  await ready(page);
  await page.getByTestId('cold-run').click();
  await expect(page.getByTestId('count')).toBeVisible();
  const ms = Date.now() - t0;
  console.log(`time to first query result: ${ms} ms`);
  expect(ms).toBeLessThan(3000);
});

test('phone cold open: four tiles in two columns, quote on the first screen, Run within 1.3 screens', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${ORIGIN}/`);
  await ready(page);
  const m = await page.evaluate(() => {
    const rect = (s: string) => (document.querySelector(s) as HTMLElement).getBoundingClientRect();
    const visible = [...document.querySelectorAll<HTMLElement>('.tile')].filter(
      (t) => t.offsetParent !== null,
    );
    return {
      quoteTop: rect('.agent blockquote').top + scrollY,
      runBottom: rect('[data-testid=cold-run]').bottom + scrollY,
      visible: visible.map((t) => t.querySelector('.label')?.textContent ?? ''),
      columns: new Set(visible.map((t) => Math.round(t.getBoundingClientRect().left))).size,
      kicker: document.querySelector('.cold .kicker')?.textContent ?? '',
    };
  });
  expect(m.visible).toHaveLength(tiles.filter((t) => t.label !== 'Conversations').length);
  expect(m.visible).not.toContain('Conversations');
  expect(m.columns).toBe(2);
  expect(m.kicker).toContain('100 conversations');
  expect(m.quoteTop).toBeLessThan(844);
  expect(m.runBottom).toBeLessThan(844 * 1.3);
});

test('desktop cold open keeps all tiles visible', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${ORIGIN}/`);
  await ready(page);
  const shown = await page.evaluate(
    () => [...document.querySelectorAll<HTMLElement>('.tile')].filter((t) => t.offsetParent !== null).length,
  );
  expect(shown).toBe(tiles.length);
});
