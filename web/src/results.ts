import { ROW_LIMIT } from './config';
import { copy } from './copy';
import type { Cell, QueryResult } from './db';
import { h } from './dom';

const CLIP = 80;

function cellNode(v: Cell): { node: HTMLElement; numeric: boolean } {
  if (v === null) return { node: h('span', { class: 'null' }, copy.case.nullCell), numeric: false };
  if (typeof v === 'number') return { node: h('span', {}, String(v)), numeric: true };
  if (v.length <= CLIP) return { node: h('span', {}, v), numeric: false };
  const text = h('span', { class: 'clip' }, `${v.slice(0, CLIP).trimEnd()}...`);
  const btn = h('button', { type: 'button', class: 'more', 'aria-expanded': 'false' }, copy.case.showMore);
  btn.addEventListener('click', () => {
    const open = btn.getAttribute('aria-expanded') === 'true';
    btn.setAttribute('aria-expanded', String(!open));
    btn.textContent = open ? copy.case.showMore : copy.case.showLess;
    text.textContent = open ? `${v.slice(0, CLIP).trimEnd()}...` : v;
    text.classList.toggle('open', !open);
  });
  return { node: h('span', { class: 'longcell' }, text, btn), numeric: false };
}

/** The status line and the table for a result, or the plain error. */
export function renderResult(r: QueryResult | null, idPrefix: string): HTMLElement {
  if (!r) return h('p', { class: 'muted result-empty' }, copy.case.resultsEmpty);
  if (!r.ok) {
    return h(
      'div',
      { class: 'qerror', role: 'alert' },
      h('span', { class: 'label' }, copy.case.errorLabel),
      h('pre', {}, r.error),
    );
  }
  const shown = r.rows.length;
  const status = h(
    'p',
    { class: 'result-status mono', id: `${idPrefix}-status` },
    h('span', {}, r.columns.length === 0 ? copy.case.noRows : copy.case.rowCount(shown, r.total, r.capped)),
    h('span', { class: 'sep', 'aria-hidden': 'true' }, '/'),
    h('span', {}, copy.case.took(r.ms)),
  );
  if (r.columns.length === 0 || (shown === 0 && r.total === 0)) {
    return h('div', { class: 'result' }, status, h('p', { class: 'muted' }, copy.case.noRows));
  }
  const numeric = r.columns.map(() => true);
  const body = r.rows.map((row) =>
    h(
      'tr',
      {},
      row.map((v, i) => {
        const c = cellNode(v);
        if (!c.numeric && v !== null) numeric[i] = false;
        return h('td', { class: c.numeric ? 'num' : '' }, c.node);
      }),
    ),
  );
  const table = h(
    'table',
    { class: 'rtable', 'aria-describedby': `${idPrefix}-status` },
    h('caption', { class: 'sr-only' }, copy.case.resultsLabel),
    h(
      'thead',
      {},
      h(
        'tr',
        {},
        r.columns.map((c, i) => h('th', { scope: 'col', class: numeric[i] ? 'num' : '' }, c)),
      ),
    ),
    h('tbody', {}, body),
  );
  const wrap = h(
    'div',
    { class: 'rwrap', tabindex: '0', role: 'region', 'aria-label': copy.case.resultsLabel },
    table,
  );
  return h(
    'div',
    { class: 'result' },
    status,
    wrap,
    r.total > ROW_LIMIT || r.capped ? h('p', { class: 'muted small' }, copy.case.truncated) : null,
  );
}
