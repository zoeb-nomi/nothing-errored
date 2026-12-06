import { autocompletion, closeBrackets } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { SQLite, sql } from '@codemirror/lang-sql';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorState, Prec } from '@codemirror/state';
import { drawSelection, EditorView, keymap, placeholder } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import type { TableInfo } from './db';

export interface SqlEditor {
  view: EditorView;
  get(): string;
  set(text: string): void;
  insert(text: string): void;
  focus(): void;
  destroy(): void;
}

const theme = EditorView.theme(
  {
    '&': {
      color: 'var(--ink)',
      backgroundColor: 'var(--bg-2)',
      fontSize: '14px',
    },
    '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.6', overflow: 'auto' },
    '.cm-content': { padding: '14px 0', minHeight: '7.5em', caretColor: 'var(--ink)' },
    '.cm-line': { padding: '0 16px' },
    '&.cm-focused': { outline: '2px solid var(--ink)', outlineOffset: '2px' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--ink)', borderLeftWidth: '2px' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': {
      backgroundColor: 'rgba(243,238,228,.22)',
    },
    '.cm-placeholder': { color: 'var(--ink-3)' },
    '.cm-tooltip': {
      backgroundColor: 'var(--raise)',
      border: '1px solid var(--rule-2)',
      color: 'var(--ink)',
      fontFamily: 'var(--mono)',
      fontSize: '13px',
    },
    '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: 'var(--ink)', color: 'var(--bg)' },
    '.cm-completionDetail': { color: 'var(--ink-3)' },
    '.cm-tooltip-autocomplete ul li[aria-selected] .cm-completionDetail': { color: 'var(--bg)' },
  },
  { dark: true },
);

const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword, t.modifier], color: '#f3eee4', fontWeight: '500' },
  { tag: [t.string, t.special(t.string)], color: '#d6bf91' },
  { tag: [t.number, t.bool, t.null], color: '#f3eee4' },
  { tag: [t.lineComment, t.blockComment], color: '#9a9386', fontStyle: 'italic' },
  { tag: [t.typeName, t.standard(t.name)], color: '#cac3b5' },
  { tag: [t.name, t.propertyName], color: '#cac3b5' },
  { tag: [t.operator, t.punctuation, t.paren, t.separator], color: '#9a9386' },
]);

export function createSqlEditor(
  parent: HTMLElement,
  opts: {
    doc: string;
    schema: TableInfo[];
    label: string;
    readOnly?: boolean;
    placeholderText?: string;
    onRun: () => void;
  },
): SqlEditor {
  const schema: Record<string, string[]> = {};
  for (const tb of opts.schema) schema[tb.name] = tb.columns.map((c) => c.name);
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: opts.doc,
      extensions: [
        Prec.highest(
          keymap.of([
            {
              key: 'Mod-Enter',
              run: () => {
                opts.onRun();
                return true;
              },
            },
          ]),
        ),
        history(),
        drawSelection(),
        closeBrackets(),
        autocompletion({ icons: false }),
        sql({ dialect: SQLite, schema, upperCaseKeywords: true }),
        syntaxHighlighting(highlight),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({
          'aria-label': opts.label,
          spellcheck: 'false',
          autocapitalize: 'off',
          autocorrect: 'off',
        }),
        EditorState.readOnly.of(!!opts.readOnly),
        EditorView.editable.of(!opts.readOnly),
        ...(opts.placeholderText ? [placeholder(opts.placeholderText)] : []),
        theme,
      ],
    }),
  });
  return {
    view,
    get: () => view.state.doc.toString(),
    set: (text) =>
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
        selection: { anchor: text.length },
      }),
    insert: (text) => {
      const sel = view.state.selection.main;
      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert: text },
        selection: { anchor: sel.from + text.length },
      });
      view.focus();
    },
    focus: () => view.focus(),
    destroy: () => view.destroy(),
  };
}
