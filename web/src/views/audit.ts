import { repoFileUrl } from '../config';
import { copy } from '../copy';
import type { Ctx, View } from '../ctx';
import { h } from '../dom';
import { auditRows, fastest, fmtSeconds, runsPerCell } from '../measures';
import { routeToHash } from '../state';

export function renderAudit(ctx: Ctx): View {
  const g = ctx.game.ghosts;
  const a = g?.audit;
  const title = h('h1', { class: 'display', tabindex: '-1' }, copy.audit.title);
  if (!g || !a) return { el: h('div', {}, title), focus: title };
  const rows = auditRows(g);
  const quick = fastest(rows);
  const labels = Object.values(a.families).map((f) => f.label);
  const prereg = repoFileUrl('PREREGISTRATION.md');

  const table = h(
    'table',
    { class: 'atable' },
    h('caption', { class: 'sr-only' }, copy.audit.tableCaption),
    h(
      'thead',
      {},
      h(
        'tr',
        {},
        h('th', { scope: 'col' }, copy.audit.colModel),
        h('th', { scope: 'col' }, copy.audit.colAll),
        h('th', { scope: 'col', class: 'num' }, copy.audit.colSeconds),
        h('th', { scope: 'col', class: 'num' }, copy.audit.colQueries),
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
          h('td', { class: 'mono', 'data-label': copy.audit.colAll }, copy.audit.ofRuns(r.k, r.n)),
          h('td', { class: 'mono num', 'data-label': copy.audit.colSeconds }, fmtSeconds(r.seconds)),
          h('td', { class: 'mono num', 'data-label': copy.audit.colQueries }, String(r.queries)),
        ),
      ),
    ),
  );

  const shown = rows
    .filter((r) => r.shown.length > 0)
    .map((r) =>
      h(
        'details',
        { class: 'run' },
        h('summary', {}, copy.audit.runSummary(r.label, r.shown.length)),
        h(
          'ol',
          { class: 'qlist' },
          r.shown.map((q) => h('li', {}, h('pre', {}, h('code', {}, q)))),
        ),
      ),
    );

  const el = h(
    'article',
    { class: 'audit' },
    h(
      'nav',
      { class: 'crumbs', 'aria-label': 'Case navigation' },
      h(
        'a',
        { href: routeToHash({ name: 'list' }) },
        h('span', { 'aria-hidden': 'true' }, '< '),
        copy.audit.back,
      ),
    ),
    h(
      'header',
      { class: 'page-head' },
      h('p', { class: 'kicker' }, copy.audit.kicker),
      title,
      h('p', { class: 'lede' }, copy.audit.setup(rows.length)),
    ),
    h(
      'section',
      { class: 'task', 'aria-labelledby': 'task-h' },
      h('h2', { id: 'task-h', class: 'label' }, copy.audit.taskLabel),
      h('blockquote', { 'data-testid': 'audit-task' }, h('p', {}, a.task)),
    ),
    h(
      'div',
      { class: 'audit-top' },
      h(
        'section',
        { class: 'finding', 'aria-label': copy.audit.kicker },
        h('span', { class: 'finding-rule', 'aria-hidden': 'true' }),
        h(
          'div',
          {},
          h(
            'p',
            { class: 'finding-num', 'data-testid': 'audit-finding' },
            h('b', {}, copy.audit.findingNum(a.all_four_found_total, a.n_total)),
            ' ',
            h('span', {}, copy.audit.findingRest(Object.keys(a.families).length)),
          ),
          quick
            ? h(
                'p',
                { class: 'finding-fast' },
                copy.audit.shortest(quick.label, fmtSeconds(quick.seconds), quick.queries, rows.length),
              )
            : null,
          h('p', { class: 'finding-fam muted' }, copy.audit.families(labels)),
        ),
      ),
      h(
        'div',
        { class: 'audit-table' },
        h(
          'div',
          { class: 'tbl-wrap', tabindex: '0', role: 'region', 'aria-label': copy.audit.tableCaption },
          table,
        ),
        h(
          'p',
          { class: 'muted small', 'data-testid': 'audit-notranking' },
          copy.audit.notRanking(a.n_per_model),
        ),
      ),
    ),
    h('div', { class: 'shown' }, shown, h('p', { class: 'muted small' }, copy.audit.runNote)),
    h(
      'section',
      { class: 'limits', 'aria-labelledby': 'lim-h' },
      h('h2', { id: 'lim-h', class: 'sec-h' }, copy.audit.limitsTitle),
      h(
        'ul',
        {},
        copy.audit
          .limits(a.n_per_model, a.n_total, copy.card.harness(runsPerCell(g)))
          .map((t) => h('li', {}, t)),
      ),
    ),
    h(
      'p',
      { class: 'predicted' },
      copy.audit.predicted,
      ' ',
      prereg
        ? [
            copy.audit.predictedLinkLead,
            ' ',
            h('a', { href: prereg, rel: 'noopener' }, copy.audit.predictedFile),
            '.',
          ]
        : copy.audit.predictedNoLink,
    ),
    h(
      'div',
      { class: 'actions' },
      h(
        'a',
        { class: 'btn primary', href: routeToHash({ name: 'card' }), 'data-testid': 'to-card' },
        copy.audit.toCard,
      ),
      h('a', { class: 'btn ghost', href: routeToHash({ name: 'list' }) }, copy.audit.back),
    ),
  );
  return { el, focus: title };
}
