import { copy } from '../copy';
import type { Ctx, View } from '../ctx';
import { h, isMac, reducedMotion, settle } from '../dom';
import { createSqlEditor } from '../editor';
import { renderResult } from '../results';
import { routeToHash } from '../state';

const firstNumber = (s: string): number | null => {
  const m = /\b(\d{1,4})\b/.exec(s);
  return m ? Number(m[1]) : null;
};

export function renderCold(ctx: Ctx): View {
  const { game, db } = ctx;
  const co = game.cases.cold_open;
  const firstCase = game.cases.cases[0]?.id ?? 'c1';

  // The plain conversation count is not a health tile: on a phone it lives in the eyebrow and in the
  // "how computed" list, and the console is the four health tiles in two columns.
  const isTotal = (t: { label: string }): boolean => t.label === 'Conversations';
  const total = game.tiles.find(isTotal)?.value ?? null;
  const tiles = game.tiles.map((t) =>
    h(
      'li',
      { class: isTotal(t) ? 'tile tile-total' : 'tile', 'data-testid': isTotal(t) ? 'tile-total' : null },
      h(
        'div',
        { class: 'tile-top' },
        h('span', { class: 'label' }, t.label),
        h('span', { class: 'ok' }, h('i', { 'aria-hidden': 'true' }), copy.cold.statusOk),
      ),
      h(
        'p',
        { class: 'tile-val' },
        h('b', {}, String(t.value)),
        h('span', { class: 'unit mono', 'data-short': t.unit.length <= 2 ? '1' : null }, t.unit),
      ),
      h('p', { class: 'reading mono' }, `n = ${t.n}`),
    ),
  );
  const how = h(
    'details',
    { class: 'how' },
    h('summary', {}, copy.cold.howComputed),
    h('p', { class: 'muted small' }, copy.cold.howComputedIntro),
    h(
      'dl',
      {},
      game.tiles.map((t) => [h('dt', {}, t.label), h('dd', {}, h('code', {}, t.sql))]),
    ),
  );

  const claimed = firstNumber(co.quote);
  const landing = h('div', { class: 'landing' });
  const status = h('p', { class: 'run-status mono', 'aria-live': 'polite' });
  const host = h('div', { class: 'editor-host' });
  const runBtn = h(
    'button',
    { type: 'button', class: 'btn primary', 'data-testid': 'cold-run' },
    copy.cold.run,
  );
  let busy = false;

  const editor = createSqlEditor(host, {
    doc: co.query,
    schema: db.schema,
    label: copy.case.editorLabel,
    onRun: () => void run(),
  });

  async function run(): Promise<void> {
    if (busy) return;
    busy = true;
    runBtn.setAttribute('aria-disabled', 'true');
    status.textContent = copy.cold.running;
    const r = await db.run(editor.get());
    busy = false;
    runBtn.removeAttribute('aria-disabled');
    landing.replaceChildren();
    landing.classList.remove('in');
    if (!r.ok) {
      status.textContent = '';
      landing.append(renderResult(r, 'cold'));
      return;
    }
    status.textContent = copy.cold.ran(r.ms);
    ctx.update((p) => (p.coldDone ? p : { ...p, coldDone: true }));
    const first = r.rows[0]?.[0];
    const single = r.rows.length === 1 && r.columns.length === 1 && typeof first === 'number';
    const part: HTMLElement[] = [];
    if (single) {
      const caption =
        claimed !== null && first !== claimed
          ? copy.cold.claimVsLog(claimed, first)
          : copy.cold.countCaption(first);
      part.push(
        h(
          'div',
          { class: 'count', role: 'status' },
          h('span', { class: 'count-rule', 'aria-hidden': 'true' }),
          h(
            'div',
            {},
            h('p', { class: 'count-num', 'data-testid': 'count' }, String(first)),
            h('p', { class: 'count-cap' }, caption),
          ),
        ),
      );
    } else {
      part.push(renderResult(r, 'cold'));
    }
    part.push(
      h(
        'div',
        { class: 'turn' },
        h(
          'p',
          { class: 'turn-line' },
          [
            copy.cold.turn(game.cases.cases.length),
            game.ghosts?.audit ? copy.cold.afterwards(game.ghosts.models.length) : null,
          ]
            .filter(Boolean)
            .join(' '),
        ),
        h(
          'div',
          { class: 'actions' },
          h(
            'a',
            {
              class: 'btn primary',
              href: routeToHash({ name: 'case', id: firstCase }),
              'data-testid': 'start-case',
            },
            copy.cold.start,
          ),
          h('a', { class: 'tl', href: routeToHash({ name: 'list' }) }, copy.cold.skip),
        ),
      ),
    );
    landing.append(...part);
    settle(landing);
    requestAnimationFrame(() => landing.classList.add('in'));
    landing
      .querySelector<HTMLElement>('.turn')
      ?.scrollIntoView?.({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }
  runBtn.addEventListener('click', () => void run());

  const title = h('h1', { class: 'display', tabindex: '-1' }, copy.cold.title);
  const el = h(
    'div',
    { class: 'cold' },
    h(
      'header',
      { class: 'cold-head' },
      h('p', { class: 'kicker' }, copy.cold.kicker(total)),
      title,
      h('p', { class: 'lede' }, copy.cold.lede),
    ),
    h(
      'div',
      { class: 'cold-grid' },
      h(
        'div',
        { class: 'col-a' },
        h(
          'section',
          { class: 'step', 'aria-labelledby': 'st1' },
          h(
            'h2',
            { id: 'st1', class: 'step-h' },
            h('span', { class: 'no mono', 'aria-hidden': 'true' }, '1'),
            copy.cold.stepConsole,
          ),
          h('ul', { class: 'console', 'aria-label': copy.cold.consoleTitle }, tiles),
          how,
        ),
      ),
      h(
        'div',
        { class: 'col-b' },
        h(
          'section',
          { class: 'step', 'aria-labelledby': 'st2' },
          h(
            'h2',
            { id: 'st2', class: 'step-h' },
            h('span', { class: 'no mono', 'aria-hidden': 'true' }, '2'),
            copy.cold.stepAgent,
          ),
          h(
            'figure',
            { class: 'agent' },
            h('blockquote', {}, h('p', {}, co.quote)),
            h(
              'figcaption',
              { class: 'mono' },
              `${copy.cold.agentLabel}. ${copy.cold.agentCaption(co.conversation_id)}`,
            ),
          ),
        ),
        h(
          'section',
          { class: 'step', 'aria-labelledby': 'st3' },
          h(
            'h2',
            { id: 'st3', class: 'step-h' },
            h('span', { class: 'no mono', 'aria-hidden': 'true' }, '3'),
            copy.cold.stepLog,
          ),
          h('p', { class: 'muted small' }, copy.cold.queryNote),
          h(
            'div',
            { class: 'editor-box' },
            h(
              'div',
              { class: 'editor-bar mono' },
              h('span', {}, copy.cold.queryLabel),
              h('span', {}, `SQLite, ${copy.case.runKeys(isMac())} runs`),
            ),
            host,
          ),
          h('div', { class: 'toolbar' }, runBtn, status),
          landing,
          h('p', { class: 'phone-note muted small' }, copy.cold.phoneNote),
        ),
      ),
    ),
  );
  return { el, focus: title, destroy: () => editor.destroy() };
}
