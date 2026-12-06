import { copy } from '../copy';
import type { Ctx, View } from '../ctx';
import type { RunShow } from '../data';
import { h, paragraphs } from '../dom';
import { type CellRow, featuredRow, fmtSeconds, revealRows, revealSummary, runsPerCell } from '../measures';
import { allDone, caseOf, routeToHash } from '../state';

function runList(kind: 'solved' | 'failed', run: RunShow): HTMLElement {
  const label =
    kind === 'solved' ? copy.reveal.solvedRun(run.queries.length) : copy.reveal.failedRun(run.queries.length);
  return h(
    'details',
    { class: 'run' },
    h('summary', {}, label),
    h(
      'ol',
      { class: 'qlist' },
      run.queries.map((q) => h('li', {}, h('pre', {}, h('code', {}, q)))),
    ),
    run.submissions.length
      ? h(
          'p',
          { class: 'muted small mono' },
          `${copy.reveal.submissionsLabel}: ${run.submissions.join(', ')}`,
        )
      : null,
  );
}

const queryBlocks = (qs: string[]): HTMLElement =>
  h(
    'ol',
    { class: 'qlist open' },
    qs.map((q) => h('li', {}, h('pre', {}, h('code', {}, q)))),
  );

/** The compact table of counts, one row per model, with no ordering by result. */
function countsTable(rows: CellRow[]): HTMLElement {
  return h(
    'div',
    { class: 'tbl-wrap', tabindex: '0', role: 'region', 'aria-label': copy.reveal.tableCaption },
    h(
      'table',
      { class: 'atable rtbl', 'data-testid': 'reveal-table' },
      h('caption', { class: 'sr-only' }, copy.reveal.tableCaption),
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          h('th', { scope: 'col' }, copy.reveal.colModel),
          h('th', { scope: 'col' }, copy.reveal.colFirst),
          h('th', { scope: 'col', class: 'num' }, copy.reveal.colSeconds),
          h('th', { scope: 'col', class: 'num' }, copy.reveal.colQueries),
        ),
      ),
      h(
        'tbody',
        {},
        rows.map((r) =>
          h(
            'tr',
            {},
            h('th', { scope: 'row' }, r.label),
            h(
              'td',
              { class: 'mono', 'data-label': copy.reveal.colFirst },
              copy.reveal.ofRuns(r.k, r.n),
              r.broken > 0 ? ` (${copy.reveal.broken(r.broken)})` : '',
            ),
            h(
              'td',
              { class: 'mono num', 'data-label': copy.reveal.colSeconds },
              r.seconds !== null ? fmtSeconds(r.seconds) : '-',
            ),
            h(
              'td',
              { class: 'mono num', 'data-label': copy.reveal.colQueries },
              r.queriesMedian !== null ? String(r.queriesMedian) : '-',
            ),
          ),
        ),
      ),
    ),
  );
}

export function renderReveal(ctx: Ctx, id: string): View {
  const cases = ctx.game.cases.cases;
  const idx = cases.findIndex((c) => c.id === id);
  const def = cases[idx]!;
  const cp = caseOf(ctx.progress(), id);
  const ghosts = ctx.game.ghosts;
  const n = runsPerCell(ghosts);
  const ids = cases.map((c) => c.id);
  const rows = revealRows(ghosts, id);

  const you =
    cp.status === 'solved'
      ? copy.reveal.youSolved(cp.solvedOn ?? cp.submissions, cp.hints)
      : copy.reveal.youMissed;

  const feat = featuredRow(rows);
  const mine = cp.status === 'solved' ? cp.query : undefined;
  const others = rows.filter((r) => (r !== feat && r.solvedRun) || r.failedRun);
  const models =
    rows.length > 0
      ? [
          ...(feat?.solvedRun
            ? [
                h(
                  'div',
                  { class: `rwork${mine ? ' two' : ''}`, 'data-testid': 'reveal-work' },
                  h(
                    'div',
                    { class: 'rwork-model' },
                    h(
                      'p',
                      { class: 'rwork-h', 'data-testid': 'reveal-featured' },
                      copy.reveal.featured(feat.label, feat.solvedRun.queries.length),
                    ),
                    queryBlocks(feat.solvedRun.queries),
                  ),
                  mine
                    ? h(
                        'div',
                        { class: 'rwork-you' },
                        h('p', { class: 'rwork-h' }, copy.reveal.yourQueryLabel),
                        queryBlocks([mine]),
                      )
                    : null,
                ),
              ]
            : []),
          countsTable(rows),
          h('p', { class: 'summary-line', 'data-testid': 'reveal-summary' }, revealSummary(rows)),
          ...(others.length
            ? [
                h(
                  'div',
                  { class: 'others' },
                  h('h3', { class: 'label' }, copy.reveal.otherRuns),
                  others.map((r) =>
                    h(
                      'div',
                      { class: 'mother' },
                      h('p', { class: 'mname' }, r.label),
                      r === feat ? null : r.solvedRun ? runList('solved', r.solvedRun) : null,
                      r.failedRun ? runList('failed', r.failedRun) : null,
                    ),
                  ),
                ),
              ]
            : []),
        ]
      : [
          h(
            'div',
            { class: 'norun' },
            h('p', { class: 'norun-h' }, copy.reveal.noRuns),
            h('p', { class: 'muted' }, copy.reveal.noRunsDetail),
          ),
        ];

  const nextCase = cases[idx + 1];
  const finished = allDone(ctx.progress(), ids);
  const nextOpen = cases.slice(idx + 1).find((c) => caseOf(ctx.progress(), c.id).status === 'open');
  const hasAudit = !!ghosts?.audit;
  const primary = finished
    ? hasAudit
      ? h(
          'a',
          { class: 'btn primary', href: routeToHash({ name: 'audit' }), 'data-testid': 'to-audit' },
          copy.reveal.toAudit,
        )
      : h(
          'a',
          { class: 'btn primary', href: routeToHash({ name: 'card' }), 'data-testid': 'to-card' },
          copy.reveal.toCard,
        )
    : nextOpen || nextCase
      ? h(
          'a',
          {
            class: 'btn primary',
            href: routeToHash({ name: 'case', id: (nextOpen ?? nextCase)!.id }),
            'data-testid': 'next-case',
          },
          copy.reveal.nextCase,
        )
      : h('a', { class: 'btn primary', href: routeToHash({ name: 'list' }) }, copy.reveal.toList);
  const actions = h(
    'div',
    { class: 'actions' },
    primary,
    h('a', { class: 'btn ghost', href: routeToHash({ name: 'list' }) }, copy.reveal.toList),
    finished ? null : h('span', { class: 'muted small' }, copy.reveal.notFinished),
  );

  const title = h('h1', { class: 'display', tabindex: '-1' }, copy.reveal.title);
  const el = h(
    'article',
    { class: 'reveal' },
    h(
      'nav',
      { class: 'crumbs', 'aria-label': 'Case navigation' },
      h(
        'a',
        { href: routeToHash({ name: 'list' }) },
        h('span', { 'aria-hidden': 'true' }, '< '),
        copy.case.back,
      ),
      h('a', { href: routeToHash({ name: 'case', id }), class: 'muted' }, def.title),
    ),
    h(
      'header',
      { class: 'page-head' },
      h('p', { class: 'kicker' }, `${copy.reveal.kicker(idx + 1)}: ${def.title}`),
      title,
      h('p', { class: 'you mono' }, h('span', { class: 'label' }, copy.reveal.you), ` ${you}`),
    ),
    ...(cp.status === 'solved' && cp.answer
      ? [
          h(
            'section',
            { class: 'myanswer', 'aria-labelledby': 'mya-h' },
            h('h2', { id: 'mya-h', class: 'label' }, copy.reveal.yourAnswer),
            h('p', { class: 'mono', 'data-testid': 'my-answer' }, cp.answer),
          ),
        ]
      : []),
    h(
      'section',
      { class: 'debrief', 'aria-labelledby': 'deb-h' },
      h('h2', { id: 'deb-h', class: 'label' }, copy.reveal.debriefTitle),
      paragraphs(def.debrief),
    ),
    h(
      'section',
      { class: 'models', 'aria-labelledby': 'mod-h' },
      h('h2', { id: 'mod-h', class: 'sec-h' }, copy.reveal.harness(n)),
      h('p', { class: 'muted small' }, copy.reveal.harnessDetail),
      ...models,
      h('p', { class: 'muted small' }, copy.reveal.notRanking),
    ),
    actions,
  );
  return { el, focus: title };
}
