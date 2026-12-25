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
  // Scan only a settled screen: fonts loaded, entry animations finished (a scan mid-fade reads a half-transparent number).
  await page.waitForSelector('main[data-settled="true"]');
  await page.waitForFunction(() => {
    const l = document.querySelector<HTMLElement>('.landing');
    return l?.dataset.settled !== 'false';
  });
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
test.beforeEach(async ({ context, page }) => {
  served = await serve(context, { ghosts: 'fixture' });
  // Stress aid: E2E_THROTTLE=6 slows the CPU six times, to provoke timing defects.
  const rate = Number(process.env.E2E_THROTTLE ?? 0);
  if (rate > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate });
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
  await expect(page.locator('.turn-line')).toContainText(
    'Afterwards, see what three Claude models did with the same logs and no case.',
  );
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
  await expect(page.locator('.rtbl tbody tr')).toHaveCount(3);
  await expect(page.locator('.rtbl tbody tr').first()).toContainText('of 5 runs');
  await expect(page.getByTestId('reveal-featured')).toHaveText(
    'Claude Sonnet 5.5 solved this in 2 queries. These are the queries.',
  );
  await expect(page.locator('.rwork-model pre')).toHaveCount(2);
  await expect(page.locator('.rwork-model pre').first()).toBeVisible(); // expanded by default
  await expect(page.locator('.rwork-you pre')).toContainText('SELECT'); // the player's own last query, from the hint run
  await expect(page.locator('.rwork-you .rwork-h')).toHaveText('Your last query');
  await expect(page.getByTestId('reveal-summary')).toHaveText(
    'All three models were correct on their first submission in every run.',
  );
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
  await page.getByTestId('to-audit').click();
  await expect(page).toHaveURL(/#audit$/);
  await expect(page.getByTestId('audit-finding')).toHaveText(
    '14 of 15 runs submitted at least one id from each of the four kinds of failure.',
  );
  await axe(page, 'audit (fixture ghosts)');
  await page.getByTestId('to-card').click();
  await expect(page).toHaveURL(/#card$/);
  await expect(page.locator('h1')).toHaveText('Your result');
  await expect(page.locator('.lede')).toContainText('4 of 4 cases solved');
  await axe(page, 'result card');
  await page.getByTestId('copy').click();
  await expect(page.getByTestId('card-msg')).toHaveText('Copied.');
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toContain('I solved 4 of 4 cases (4 without hints).');
  expect(clip).toContain('Claude models in Claude Code, 5 runs per cell. Synthetic logs.');
  expect(clip).toContain('Given the cases: ');
  expect(clip.indexOf('Given no case:')).toBeLessThan(clip.indexOf('Given the cases:'));
  expect(clip.indexOf('I solved')).toBeLessThan(clip.indexOf('Given no case:'));
  expect(clip).toContain(
    'Given no case: 14 of 15 runs submitted at least one id from all four kinds. Claude Sonnet 5.5: median 19.2 seconds, the shortest of the three. Not a ranking.',
  );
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

const finishedState = JSON.stringify({
  v: 1,
  coldDone: true,
  cases: Object.fromEntries(
    cases.cases.map((c, i) => [
      c.id,
      i === 2
        ? { status: 'missed', submissions: 3, hints: 3, solvedOn: null, gaveUp: false }
        : { status: 'solved', submissions: 1, hints: i, solvedOn: 1, gaveUp: false },
    ]),
  ),
});

const realGhosts = JSON.parse(
  readFileSync(join(webRoot, realGame ? 'public/game/ghosts.json' : 'fixtures/ghosts.json'), 'utf8'),
) as {
  models: { id: string; label: string }[];
  n_per_cell: number;
  cases: Record<string, Record<string, { first_correct: number; n: number; wall_seconds_median: number }>>;
  audit?: {
    task: string;
    all_four_found_total: number;
    n_per_model: number;
    n_total: number;
    families: Record<string, { label: string }>;
    [model: string]: unknown;
  };
};

test.describe('the open audit, with the real ghosts.json', () => {
  test.skip(!realGhosts.audit, 'no audit block in ghosts.json');
  test.beforeEach(async ({ context }) => {
    await context.unroute('**/*');
    served = await serve(context, { ghosts: 'default' });
  });

  test('locked until all four cases are done or given up, then shows exactly the numbers in ghosts.json', async ({
    page,
  }) => {
    const a = realGhosts.audit!;
    await page.goto(`${ORIGIN}/#audit`);
    await ready(page);
    await expect(page).toHaveURL(/#cases$/);
    await expect(page.getByTestId('to-audit')).toHaveCount(0);
    // three of four done is still locked
    await page.evaluate((v) => {
      const o = JSON.parse(v);
      delete o.cases.c4;
      localStorage.setItem('nothing-errored:progress:v1', JSON.stringify(o));
    }, finishedState);
    await page.goto(`${ORIGIN}/#audit`);
    await page.reload();
    await ready(page);
    await expect(page).toHaveURL(/#cases$/);
    // all four (one given up) opens it
    await page.evaluate((v) => localStorage.setItem('nothing-errored:progress:v1', v), finishedState);
    await page.goto(`${ORIGIN}/#cases`);
    await page.reload();
    await ready(page);
    await page.getByTestId('to-audit').click();
    await expect(page).toHaveURL(/#audit$/);
    await expect(page.getByTestId('audit-task')).toHaveText(a.task);
    await expect(page.getByTestId('audit-finding')).toHaveText(
      `${a.all_four_found_total} of ${a.n_total} runs submitted at least one id from each of the four kinds of failure.`,
    );
    const rows = page.locator('.atable tbody tr');
    await expect(rows).toHaveCount(realGhosts.models.length);
    for (const [i, m] of realGhosts.models.entries()) {
      const x = a[m.id] as {
        all_four_found: number;
        n: number;
        wall_seconds_median: number;
        queries_median: number;
      };
      await expect(rows.nth(i)).toContainText(m.label);
      await expect(rows.nth(i)).toContainText(`${x.all_four_found} of ${x.n} runs`);
      await expect(rows.nth(i)).toContainText(x.wall_seconds_median.toFixed(1));
      await expect(rows.nth(i).locator('td').last()).toHaveText(String(x.queries_median));
    }
    await expect(page.getByTestId('audit-notranking')).toHaveText(
      `These are counts and times from ${['zero', 'one', 'two', 'three', 'four', 'five'][a.n_per_model]} runs each. They are not a ranking.`,
    );
    await expect(page.locator('.finding-fast')).toContainText('the shortest of the three.');
    await expect(page.locator('.limits')).toContainText('Ids outside the four sets were submitted too');
    await expect(page.locator('.predicted')).toContainText('PREREGISTRATION.md');
    await expect(page.locator('.predicted')).not.toContainText(/\d+ of \d+ predictions/);
    await axe(page, 'audit');
    await expect(page.locator('details.run').first()).not.toHaveAttribute('open', '');
  });
});

test('reveal says what the counts say when a cell is 3 of 5 and a run is broken', async ({
  context,
  page,
}) => {
  await context.unroute('**/*');
  served = await serve(context, { ghosts: 'partial' });
  await page.addInitScript((v) => localStorage.setItem('nothing-errored:progress:v1', v), finishedState);
  await page.goto(`${ORIGIN}/#c1/reveal`);
  await ready(page);
  const line = page.getByTestId('reveal-summary');
  await expect(line).not.toContainText('every run');
  await expect(line).toContainText('Correct on the first submission: 13 of 15 runs across 3 models.');
  await expect(line).toContainText('1 run broken, counted as not correct.');
  await expect(page.locator('.rtbl tbody tr').first()).toContainText('3 of 5 runs');
  await expect(page.locator('details.run').first()).toBeVisible();
});

test('the statement rule: one SELECT or WITH, for players as for models', async ({ page }) => {
  await page.goto(`${ORIGIN}/#c2`);
  await ready(page);
  const run = async (sql: string) => {
    await page.locator('.cm-content').click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText(sql);
    await page.getByTestId('run').click();
  };
  for (const bad of ['DELETE FROM turns', 'PRAGMA query_only = 0', 'SELECT 1; DROP TABLE turns']) {
    await run(bad);
    await expect(page.locator('.qerror')).toContainText('Only one SELECT or WITH query runs here.');
  }
  await run('WITH x AS (SELECT 41 AS v) SELECT v + 1 AS answer FROM x;');
  await expect(page.locator('.rtable td').first()).toHaveText('42');
});

test('every hint query and the cold open query run without an error', async ({ page }) => {
  for (const c of cases.cases) {
    await page.goto(`${ORIGIN}/#${c.id}`);
    await ready(page);
    for (let i = 0; i < c.hints.length; i++) await page.getByTestId('next-hint').click();
    await page.getByTestId('hint-run').click();
    await expect(page.locator('.rtable'), c.id).toBeVisible();
    await expect(page.locator('.qerror')).toHaveCount(0);
  }
  await page.goto(`${ORIGIN}/`);
  await page.getByTestId('cold-run').click();
  await expect(page.getByTestId('count')).toBeVisible();
});

test('the result card on a phone is real text, and nothing on it is under 11 px', async ({ page }) => {
  await page.addInitScript((v) => localStorage.setItem('nothing-errored:progress:v1', v), finishedState);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(`${ORIGIN}/#card`);
  await ready(page);
  await expect(page.getByTestId('card-html')).toBeVisible();
  await expect(page.getByTestId('card-canvas')).toBeHidden();
  await expect(page.getByTestId('card-html')).toContainText('Given the cases:');
  const small = await page.evaluate(() => {
    const bad: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('.cardview *')) {
      if (el.offsetParent === null) continue;
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())) continue;
      const fs = Number.parseFloat(getComputedStyle(el).fontSize);
      if (fs < 11) bad.push(`${el.tagName}.${el.className} ${fs}`);
    }
    return bad;
  });
  expect(small).toEqual([]);
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(over).toBeLessThanOrEqual(0);
});

test('malformed game data shows a readable failure, not a blank page', async ({ page }) => {
  await page.route('**/game/cases.json', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '{"salt":"x","cases":[{"id":1}]}' }),
  );
  await page.goto(`${ORIGIN}/`);
  await expect(page.getByRole('alert')).toContainText('The game files did not load.');
  await expect(page.getByRole('alert')).toContainText('cases.json');
});

test('tampered progress cannot leave a dead form', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'nothing-errored:progress:v1',
      JSON.stringify({ v: 1, coldDone: true, cases: { c1: { status: 'open', submissions: 3, hints: 0 } } }),
    ),
  );
  await page.goto(`${ORIGIN}/#c1`);
  await ready(page);
  await expect(page.getByTestId('verdict')).toContainText('Not solved');
  await expect(page.getByTestId('answer')).toHaveCount(0);
});

test('no en or em dash anywhere a visitor can read: text, pseudo-element content, and the stylesheet', async ({
  page,
}) => {
  await page.addInitScript((v) => localStorage.setItem('nothing-errored:progress:v1', v), finishedState);
  for (const hash of ['#start', '#cases', '#c1', '#c1/reveal', '#audit', '#card', '#about']) {
    await page.goto(`${ORIGIN}/${hash}`);
    await ready(page);
    await page.waitForSelector('main[data-settled="true"]');
    const found = await page.evaluate(() => {
      const bad: string[] = [];
      const dash = /[–—]/;
      if (dash.test(document.body.textContent ?? '')) bad.push('text');
      for (const el of document.querySelectorAll('*')) {
        for (const pseudo of ['::before', '::after']) {
          if (dash.test(getComputedStyle(el, pseudo).content)) bad.push(`${el.tagName}${pseudo}`);
        }
      }
      return bad;
    });
    expect(found, hash).toEqual([]);
  }
  const css = readFileSync(join(webRoot, 'src/style.css'), 'utf8');
  expect(css).not.toMatch(/content:\s*['"][^'"]*(?:[–—]|\\2013|\\2014)/i);
});

test('the schema browser lists the values of small columns, computed from the database', async ({ page }) => {
  await page.goto(`${ORIGIN}/#c1`);
  await ready(page);
  if (!(await page.locator('details.schema').evaluate((d: HTMLDetailsElement) => d.open)))
    await page.locator('.schema summary').click();
  const av = page.getByTestId('values-conversations.agent_version');
  await expect(av).toContainText('values:');
  await expect(av.locator('.vchip')).toHaveText(['v0', 'v1']);
  await expect(page.getByTestId('values-tool_calls.tool').locator('.vchip')).not.toHaveCount(0);
  await expect(page.getByTestId('values-turns.customer_msg')).toHaveCount(0);
  await expect(page.getByTestId('values-tool_calls.args')).toHaveCount(0);
  // clicking a value puts it, quoted, in the editor
  await page.locator('.cm-content').click();
  await av.locator('.vchip').first().click();
  await expect(page.locator('.cm-content')).toContainText("'v0'");
  await axe(page, 'case view with values');
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(over).toBeLessThanOrEqual(0);
});

test('the reveal shows the answer the player gave, and nothing when they gave up', async ({ page }) => {
  await page.goto(`${ORIGIN}/#c1`);
  await ready(page);
  await submitAnswer(page, `  ${answers().c1}  `);
  await page.getByTestId('to-reveal').click();
  await expect(page.getByTestId('my-answer')).toHaveText(answers().c1!.trim());
  await page.goto(`${ORIGIN}/#c2`);
  await page.getByTestId('give-up').click();
  await page.getByTestId('give-up-yes').click();
  await page.getByTestId('to-reveal').click();
  await expect(page.getByTestId('my-answer')).toHaveCount(0);
});

test('the cold open leaves out the afterwards sentence when ghosts.json has no audit block', async ({
  context,
  page,
}) => {
  await context.unroute('**/*');
  served = await serve(context, { ghosts: 'empty' });
  await page.goto(`${ORIGIN}/`);
  await ready(page);
  await page.getByTestId('cold-run').click();
  await expect(page.locator('.turn-line')).toBeVisible();
  await expect(page.locator('.turn-line')).not.toContainText('Afterwards');
});
