import { MAX_HINTS, MAX_SUBMISSIONS } from '../config';
import { copy } from '../copy';
import type { Ctx, View } from '../ctx';
import type { CaseDef } from '../data';
import type { QueryResult } from '../db';
import { announce, h, isMac, paragraphs } from '../dom';
import { createSqlEditor } from '../editor';
import { checkAnswer } from '../norm';
import { renderResult } from '../results';
import { shortValue, sqlLiteral } from '../schema';
import { caseOf, giveUp, revealHint, routeToHash, submissionsLeft, submit } from '../state';

const isQuery = (s: string): boolean => /^\s*(select|with)\b/i.test(s);

export function renderCase(ctx: Ctx, id: string): View {
  const cases = ctx.game.cases.cases;
  const idx = cases.findIndex((c) => c.id === id);
  const def = cases[idx] as CaseDef;
  const { db, session } = ctx;
  const salt = ctx.game.cases.salt;
  const hintTotal = Math.min(MAX_HINTS, def.hints.length);

  // ------------------------------------------------------------------ workspace
  const draft = session.drafts.get(id) ?? '';
  const host = h('div', { class: 'editor-host' });
  const resultBox = h('div', { class: 'result-box', 'aria-live': 'polite' }, renderResult(null, `r-${id}`));
  const status = h('span', { class: 'run-status mono' });
  const runBtn = h(
    'button',
    { type: 'button', class: 'btn primary', 'data-testid': 'run' },
    copy.case.run,
    h('kbd', { class: 'mono' }, copy.case.runKeys(isMac())),
  );
  const clearBtn = h('button', { type: 'button', class: 'btn ghost' }, copy.case.clear);
  const historyBox = h('details', { class: 'history' });
  let busy = false;
  let runNo = 0;

  const editor = createSqlEditor(host, {
    doc: draft,
    schema: db.schema,
    label: copy.case.editorLabel,
    placeholderText: 'SELECT ...',
    onRun: () => void run(),
  });

  function renderHistory(): void {
    const list = session.history.get(id) ?? [];
    historyBox.replaceChildren(
      h('summary', {}, copy.case.historyTitle(list.length)),
      list.length === 0
        ? h('p', { class: 'muted small' }, copy.case.historyEmpty)
        : h(
            'ol',
            {},
            list.map((q) => {
              const b = h('button', { type: 'button', class: 'tl small' }, copy.case.historyLoad);
              b.addEventListener('click', () => {
                editor.set(q);
                editor.focus();
              });
              return h('li', {}, h('code', {}, q.length > 160 ? `${q.slice(0, 160)}...` : q), b);
            }),
          ),
    );
  }
  renderHistory();

  async function run(): Promise<void> {
    const sql = editor.get().trim();
    if (busy || sql === '') return;
    busy = true;
    runBtn.setAttribute('aria-disabled', 'true');
    status.textContent = copy.cold.running;
    const r: QueryResult = await db.run(sql);
    busy = false;
    runBtn.removeAttribute('aria-disabled');
    status.textContent = '';
    runNo++;
    session.drafts.set(id, editor.get());
    const hist = (session.history.get(id) ?? []).filter((q) => q !== sql);
    hist.unshift(sql);
    session.history.set(id, hist.slice(0, 30));
    renderHistory();
    if (r.ok) session.lastOk.set(id, sql);
    resultBox.replaceChildren(renderResult(r, `r-${id}-${runNo}`));
    announce(
      r.ok ? copy.case.rowCount(r.rows.length, r.total, r.capped) : `${copy.case.errorLabel}: ${r.error}`,
    );
  }
  runBtn.addEventListener('click', () => void run());
  clearBtn.addEventListener('click', () => {
    editor.set('');
    editor.focus();
  });

  const schemaGrid = h(
    'div',
    { class: 'schema-grid' },
    db.schema.map((t) => {
      const name = h(
        'button',
        { type: 'button', class: 'chip tname mono', 'aria-label': `Insert table ${t.name}` },
        t.name,
      );
      name.addEventListener('click', () => editor.insert(t.name));
      return h(
        'div',
        { class: 'tbl' },
        h('div', { class: 'tbl-head' }, name, h('span', { class: 'reading mono' }, copy.case.rows(t.rows))),
        h(
          'ul',
          {},
          t.columns.map((c) => {
            const b = h(
              'button',
              { type: 'button', class: 'chip col mono', 'aria-label': `Insert column ${c.name}` },
              c.name,
            );
            b.addEventListener('click', () => editor.insert(c.name));
            const vals = c.values?.map((v) => {
              const vb = h(
                'button',
                { type: 'button', class: 'vchip mono', 'aria-label': `Insert value ${String(v)}` },
                shortValue(v),
              );
              vb.addEventListener('click', () => editor.insert(sqlLiteral(v)));
              return vb;
            });
            return h(
              'li',
              { class: vals ? `has-values${(c.values?.length ?? 0) > 4 ? ' wide' : ''}` : '' },
              b,
              h('span', { class: 'ctype mono' }, c.type.toLowerCase()),
              vals
                ? h(
                    'span',
                    { class: 'cvals mono', 'data-testid': `values-${t.name}.${c.name}` },
                    h('span', { class: 'vlabel' }, copy.case.valuesLabel),
                    vals,
                  )
                : null,
            );
          }),
        ),
      );
    }),
  );

  const work = h(
    'section',
    { class: 'work', 'aria-labelledby': 'work-h' },
    h('h2', { id: 'work-h', class: 'sec-h' }, copy.case.editorTitle),
    h('p', { class: 'desktop-note small' }, copy.case.desktopNote),
    h(
      'details',
      { class: 'schema', open: window.matchMedia('(min-width: 700px)').matches },
      h(
        'summary',
        {},
        copy.case.schemaTitle,
        h('span', { class: 'muted small' }, ` ${copy.case.schemaHint}`),
      ),
      schemaGrid,
    ),
    h(
      'div',
      { class: 'editor-box' },
      h(
        'div',
        { class: 'editor-bar mono' },
        h('span', {}, 'SQLite'),
        h('span', {}, `${copy.case.runKeys(isMac())} runs`),
      ),
      host,
    ),
    h('div', { class: 'toolbar' }, runBtn, clearBtn, status),
    h('h3', { class: 'sec-h small-h' }, copy.case.resultsTitle),
    resultBox,
    historyBox,
  );

  // ------------------------------------------------------------------ hints
  const hintsBox = h('section', { class: 'hints', 'aria-labelledby': 'hints-h' });
  function renderHints(focusNew = false): void {
    const shown = caseOf(ctx.progress(), id).hints;
    const items = def.hints.slice(0, shown).map((text, i) => {
      const head = h('p', { class: 'label' }, copy.case.hintLabel(i + 1, hintTotal));
      if (i === def.hints.length - 1 && isQuery(text)) {
        const load = h('button', { type: 'button', class: 'btn ghost' }, copy.case.hintLoad);
        const loadRun = h(
          'button',
          { type: 'button', class: 'btn primary', 'data-testid': 'hint-run' },
          copy.case.hintRun,
        );
        load.addEventListener('click', () => {
          editor.set(text);
          work.scrollIntoView?.({ block: 'start' });
          editor.focus();
        });
        loadRun.addEventListener('click', () => {
          editor.set(text);
          void run();
          work.scrollIntoView?.({ block: 'nearest' });
        });
        return h(
          'li',
          { class: 'hint', tabindex: '-1' },
          head,
          h('pre', { class: 'hint-q', 'aria-label': copy.case.hintQueryLabel }, h('code', {}, text)),
          h('div', { class: 'actions' }, loadRun, load),
        );
      }
      return h('li', { class: 'hint', tabindex: '-1' }, head, h('p', {}, text));
    });
    const state = caseOf(ctx.progress(), id);
    const canMore = shown < hintTotal && state.status === 'open';
    const next = h(
      'button',
      { type: 'button', class: 'btn ghost', 'data-testid': 'next-hint' },
      copy.case.hintNext(shown + 1),
    );
    next.addEventListener('click', () => {
      ctx.update((p) => revealHint(p, id, hintTotal));
      renderHints(true);
      announce(copy.case.hintLabel(shown + 1, hintTotal));
    });
    const rest = canMore
      ? next
      : shown >= hintTotal
        ? h('p', { class: 'muted small' }, copy.case.hintsDone)
        : null;
    hintsBox.replaceChildren(
      h(
        'h2',
        { id: 'hints-h', class: 'sec-h' },
        copy.case.hintsTitle,
        h('span', { class: 'reading mono' }, `${shown} / ${hintTotal}`),
      ),
      ...(items.length ? [h('ol', { class: 'hint-list' }, items)] : []),
      ...(rest ? [rest] : []),
    );
    if (focusNew) hintsBox.querySelector<HTMLElement>('.hint:last-child')?.focus();
  }

  // ------------------------------------------------------------------ answer
  const answerBox = h('section', { class: 'answer', 'aria-labelledby': 'answer-h' });
  let message = '';
  function renderAnswer(focus = false): void {
    const cp = caseOf(ctx.progress(), id);
    const fmt = def.answer_format;
    const left = submissionsLeft(cp);
    const pips = h(
      'span',
      {
        class: 'pips sub-pips',
        role: 'img',
        'aria-label': copy.case.submissions(cp.submissions, MAX_SUBMISSIONS),
      },
      Array.from({ length: MAX_SUBMISSIONS }, (_, i) => h('i', { class: i < cp.submissions ? 'on' : '' })),
    );
    if (cp.status !== 'open') {
      const solved = cp.status === 'solved';
      const reveal = h(
        'a',
        { class: 'btn primary', href: routeToHash({ name: 'reveal', id }), 'data-testid': 'to-reveal' },
        copy.case.reveal,
      );
      answerBox.replaceChildren(
        h('h2', { id: 'answer-h', class: 'sec-h' }, copy.case.answerTitle),
        h(
          'div',
          {
            class: `verdict ${solved ? 'ok' : 'no'}`,
            tabindex: '-1',
            role: 'status',
            'data-testid': 'verdict',
          },
          h(
            'p',
            { class: 'verdict-h' },
            h('i', { class: `mark ${solved ? 'solid' : 'cross'}`, 'aria-hidden': 'true' }),
            solved ? copy.case.solvedTitle : copy.case.missedTitle,
          ),
          h(
            'p',
            { class: 'muted' },
            solved
              ? `${copy.case.solvedOn(cp.solvedOn ?? cp.submissions)} ${copy.case.hintsUsed(cp.hints)}`
              : copy.case.missedBody,
          ),
        ),
        h('div', { class: 'actions' }, reveal),
      );
      if (focus) answerBox.querySelector<HTMLElement>('.verdict')?.focus();
      return;
    }
    const input = h('input', {
      id: `ans-${id}`,
      class: 'field mono',
      type: 'text',
      name: 'answer',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      inputmode: fmt.kind === 'integer' ? 'numeric' : 'text',
      'aria-describedby': `ans-help-${id} ans-msg-${id}`,
      'data-testid': 'answer',
    });
    const msg = h('p', { id: `ans-msg-${id}`, class: 'msg', role: 'status', 'data-testid': 'msg' }, message);
    const form = h(
      'form',
      { class: 'answer-form', novalidate: true },
      h('label', { for: `ans-${id}`, class: 'sr-only' }, copy.case.answerLabel),
      h(
        'p',
        { id: `ans-help-${id}`, class: 'muted small' },
        copy.case.answerFormat[fmt.kind] ?? '',
        ' ',
        h('span', { class: 'mono' }, copy.case.answerExample(fmt.example)),
      ),
      h(
        'div',
        { class: 'field-row' },
        input,
        h('button', { type: 'submit', class: 'btn primary', 'data-testid': 'submit' }, copy.case.submit),
      ),
      h(
        'div',
        { class: 'sub-row mono' },
        pips,
        h(
          'span',
          {},
          `${copy.case.submissions(cp.submissions, MAX_SUBMISSIONS)}, ${copy.case.submissionsLeft(left)}`,
        ),
      ),
      msg,
    );
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = checkAnswer(salt, def, input.value);
      if (v === 'empty') {
        message = copy.case.empty;
        msg.textContent = message;
        input.focus();
        return;
      }
      ctx.update((p) => submit(p, id, v === 'correct', input.value, session.lastOk.get(id)));
      const after = caseOf(ctx.progress(), id);
      if (v === 'wrong') {
        message = after.status === 'open' ? copy.case.wrong(submissionsLeft(after)) : copy.case.wrongLast;
      } else message = '';
      renderAnswer(after.status !== 'open');
      renderHints();
      if (after.status === 'open') {
        answerBox.querySelector<HTMLInputElement>('input')?.focus();
        announce(message);
      }
    });

    const giveBtn = h(
      'button',
      { type: 'button', class: 'tl danger', 'data-testid': 'give-up' },
      copy.case.giveUp,
    );
    const giveBox = h('div', { class: 'give' }, giveBtn);
    giveBtn.addEventListener('click', () => {
      const yes = h(
        'button',
        { type: 'button', class: 'btn ghost small', 'data-testid': 'give-up-yes' },
        copy.case.giveUpYes,
      );
      const no = h('button', { type: 'button', class: 'btn ghost small' }, copy.case.giveUpNo);
      giveBox.replaceChildren(
        h('p', { class: 'muted small', role: 'alert' }, copy.case.giveUpConfirm),
        h('div', { class: 'actions' }, yes, no),
      );
      yes.addEventListener('click', () => {
        ctx.update((p) => giveUp(p, id));
        message = '';
        renderAnswer(true);
        renderHints();
      });
      no.addEventListener('click', () => {
        giveBox.replaceChildren(giveBtn);
        giveBtn.focus();
      });
      no.focus();
    });
    answerBox.replaceChildren(
      h('h2', { id: 'answer-h', class: 'sec-h' }, copy.case.answerTitle),
      form,
      giveBox,
    );
    if (focus) input.focus();
  }

  renderHints();
  renderAnswer();

  const title = h('h1', { class: 'display', tabindex: '-1' }, def.title);
  const prev = cases[idx - 1];
  const next = cases[idx + 1];
  const el = h(
    'article',
    { class: 'case' },
    h(
      'nav',
      { class: 'crumbs', 'aria-label': 'Case navigation' },
      h(
        'a',
        { href: routeToHash({ name: 'list' }) },
        h('span', { 'aria-hidden': 'true' }, '< '),
        copy.case.back,
      ),
      h('span', { class: 'mono muted' }, copy.case.of(idx + 1, cases.length)),
    ),
    h(
      'div',
      { class: 'case-grid' },
      h(
        'header',
        { class: 'a-story' },
        h('p', { class: 'kicker' }, `${String(idx + 1).padStart(2, '0')}`),
        title,
        h(
          'div',
          { class: 'story' },
          h('h2', { class: 'label' }, copy.case.storyLabel),
          paragraphs(def.story),
        ),
      ),
      h(
        'section',
        { class: 'a-question question', 'aria-labelledby': 'q-h' },
        h('h2', { id: 'q-h', class: 'label' }, copy.case.questionLabel),
        h('p', { class: 'q-text' }, def.question),
        h('p', { class: 'q-counts', 'data-testid': 'counts-as' }, def.counts_as),
      ),
      h('div', { class: 'a-hints' }, hintsBox),
      h('div', { class: 'a-work' }, work),
      h('div', { class: 'a-answer' }, answerBox),
    ),
    h(
      'nav',
      { class: 'pager', 'aria-label': 'Other cases' },
      prev ? h('a', { href: routeToHash({ name: 'case', id: prev.id }) }, `< ${prev.title}`) : h('span', {}),
      next ? h('a', { href: routeToHash({ name: 'case', id: next.id }) }, `${next.title} >`) : h('span', {}),
    ),
  );
  return {
    el,
    focus: title,
    destroy: () => {
      session.drafts.set(id, editor.get());
      editor.destroy();
    },
  };
}
