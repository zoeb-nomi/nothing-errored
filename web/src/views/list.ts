import { copy } from '../copy';
import type { Ctx, View } from '../ctx';
import { h } from '../dom';
import { allDone, caseOf, doneCount, routeToHash, summary } from '../state';
import { aboutSection } from './about';

export function renderList(ctx: Ctx): View {
  const cases = ctx.game.cases.cases;
  const ids = cases.map((c) => c.id);
  const p = ctx.progress();
  const done = doneCount(p, ids);

  const rows = cases.map((c, i) => {
    const cp = caseOf(p, c.id);
    let status: string = copy.list.statusNew;
    let mark = 'hollow';
    if (cp.status === 'solved') {
      status = cp.hints > 0 ? copy.list.statusSolvedHints(cp.hints) : copy.list.statusSolved;
      mark = 'solid';
    } else if (cp.status === 'missed') {
      status = copy.list.statusMissed;
      mark = 'cross';
    } else if (cp.hints > 0 || cp.submissions > 0) status = copy.list.statusProgress;
    const target =
      cp.status === 'open'
        ? routeToHash({ name: 'case', id: c.id })
        : routeToHash({ name: 'reveal', id: c.id });
    return h(
      'li',
      {},
      h(
        'a',
        { class: 'case-row', href: target, 'data-testid': `row-${c.id}` },
        h('span', { class: 'row-no mono' }, String(i + 1).padStart(2, '0')),
        h('span', { class: 'row-title' }, c.title),
        h(
          'span',
          { class: 'row-status mono' },
          h('i', { class: `mark ${mark}`, 'aria-hidden': 'true' }),
          status,
        ),
        h(
          'span',
          { class: 'row-go mono' },
          cp.status === 'open' ? copy.list.open : copy.list.review,
          h('span', { 'aria-hidden': 'true' }, ' >'),
        ),
      ),
    );
  });

  const finished = allDone(p, ids);
  const s = summary(p, ids);
  const title = h('h1', { class: 'display', tabindex: '-1' }, copy.list.title(cases.length));

  const resetBtn = h('button', { type: 'button', class: 'tl danger' }, copy.list.reset);
  const resetBox = h('span', { class: 'reset' }, resetBtn);
  resetBtn.addEventListener('click', () => {
    const yes = h('button', { type: 'button', class: 'btn ghost small' }, copy.list.resetConfirmYes);
    const no = h('button', { type: 'button', class: 'btn ghost small' }, copy.list.resetConfirmNo);
    resetBox.replaceChildren(
      h('span', { class: 'muted small', role: 'alert' }, copy.list.resetConfirm),
      yes,
      no,
    );
    yes.addEventListener('click', () => ctx.reset());
    no.addEventListener('click', () => {
      resetBox.replaceChildren(resetBtn);
      resetBtn.focus();
    });
    no.focus();
  });

  const el = h(
    'div',
    { class: 'list' },
    h(
      'header',
      { class: 'page-head' },
      h('p', { class: 'kicker' }, copy.list.kicker),
      title,
      h('p', { class: 'lede' }, copy.list.lede(cases.length)),
      h(
        'p',
        { class: 'progress mono' },
        h(
          'span',
          { class: 'pips', 'aria-hidden': 'true' },
          ids.map((id) => h('i', { class: caseOf(p, id).status === 'open' ? '' : 'on' })),
        ),
        copy.list.progress(done, ids.length),
      ),
    ),
    h('ol', { class: 'case-list' }, rows),
    h(
      'div',
      { class: 'list-foot' },
      finished
        ? h(
            'div',
            { class: 'actions' },
            ctx.game.ghosts?.audit
              ? h(
                  'a',
                  { class: 'btn primary', href: routeToHash({ name: 'audit' }), 'data-testid': 'to-audit' },
                  copy.list.auditReady,
                )
              : null,
            h(
              'a',
              {
                class: `btn ${ctx.game.ghosts?.audit ? 'ghost' : 'primary'}`,
                href: routeToHash({ name: 'card' }),
                'data-testid': 'to-card',
              },
              `${copy.list.cardReady} (${s.solved}/${s.total})`,
            ),
          )
        : h('p', { class: 'muted small' }, copy.list.cardLocked(cases.length)),
      resetBox,
    ),
    aboutSection('h2', ctx),
  );
  return { el, focus: title };
}
