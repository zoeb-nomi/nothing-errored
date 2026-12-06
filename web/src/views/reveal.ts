import { MAX_SUBMISSIONS } from '../config';
import { copy } from '../copy';
import type { Ctx, View } from '../ctx';
import { DEFAULT_N, type GhostCell, hasRuns, type RunShow } from '../data';
import { h, paragraphs } from '../dom';
import { allDone, caseOf, routeToHash } from '../state';

function pips(k: number, n: number): HTMLElement {
  return h(
    'span',
    { class: 'rpips', role: 'img', 'aria-label': copy.reveal.pipsLabel(k, n) },
    Array.from({ length: n }, (_, i) => h('i', { class: i < k ? 'on' : '' })),
  );
}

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

function modelCard(label: string, c: GhostCell): HTMLElement {
  const run = [
    c.show.solved_run ? runList('solved', c.show.solved_run) : null,
    c.show.failed_run ? runList('failed', c.show.failed_run) : null,
  ];
  return h(
    'li',
    { class: 'mcard' },
    h('h3', { class: 'mname' }, label),
    h('p', { class: 'mval mono' }, h('b', {}, String(c.first_correct)), ` of ${c.n} runs`),
    h('p', { class: 'label' }, copy.reveal.firstCorrect),
    pips(c.first_correct, c.n),
    h('p', { class: 'muted small mono' }, copy.reveal.solvedWithin(c.solved, c.n, MAX_SUBMISSIONS)),
    c.queries_solved.length
      ? h('p', { class: 'muted small mono' }, copy.reveal.queriesSolved(c.queries_solved))
      : null,
    c.broken > 0 ? h('p', { class: 'muted small mono' }, copy.reveal.broken(c.broken)) : null,
    run,
  );
}

export function renderReveal(ctx: Ctx, id: string): View {
  const cases = ctx.game.cases.cases;
  const idx = cases.findIndex((c) => c.id === id);
  const def = cases[idx]!;
  const cp = caseOf(ctx.progress(), id);
  const ghosts = ctx.game.ghosts;
  const n = ghosts?.n_per_cell ?? DEFAULT_N;
  const ids = cases.map((c) => c.id);

  const you =
    cp.status === 'solved'
      ? copy.reveal.youSolved(cp.solvedOn ?? cp.submissions, cp.hints)
      : copy.reveal.youMissed;

  let models: HTMLElement;
  if (ghosts && hasRuns(ghosts, id)) {
    const cells = ghosts.models.flatMap((m) => {
      const c = ghosts.cases[id]?.[m.id];
      return c ? [modelCard(m.label, c)] : [];
    });
    models = h('ul', { class: 'mgrid' }, cells);
  } else {
    models = h(
      'div',
      { class: 'norun' },
      h('p', { class: 'norun-h' }, copy.reveal.noRuns),
      h('p', { class: 'muted' }, copy.reveal.noRunsDetail),
    );
  }

  const nextCase = cases[idx + 1];
  const finished = allDone(ctx.progress(), ids);
  const nextOpen = cases.slice(idx + 1).find((c) => caseOf(ctx.progress(), c.id).status === 'open');
  const actions = h(
    'div',
    { class: 'actions' },
    finished
      ? h(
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
        : h('a', { class: 'btn primary', href: routeToHash({ name: 'list' }) }, copy.reveal.toList),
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
      models,
      h('p', { class: 'muted small' }, copy.reveal.notRanking),
    ),
    actions,
  );
  return { el, focus: title };
}
