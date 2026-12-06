/** A very small element builder. Text children are always set as text, never as HTML. */
type Child = Node | string | number | null | undefined | false | Child[];
type Attrs = Record<string, string | number | boolean | null | undefined | ((e: Event) => void)>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}

function append(el: Element, children: Child[]): void {
  for (const c of children) {
    if (Array.isArray(c)) append(el, c);
    else if (c === null || c === undefined || c === false) continue;
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export const clear = (el: Element): void => {
  el.replaceChildren();
};

export const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Splits a text block on blank lines into paragraphs. */
export const paragraphs = (text: string, cls = ''): HTMLElement[] =>
  text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => h('p', cls ? { class: cls } : {}, p));

export const isMac = (): boolean => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** Live region announcer, one per page. */
let live: HTMLElement | null = null;
export function announce(text: string): void {
  if (!live) live = document.getElementById('live');
  if (!live) return;
  live.textContent = '';
  setTimeout(() => {
    if (live) live.textContent = text;
  }, 30);
}

/**
 * Marks an element as settled once fonts are loaded and its entry animations have finished:
 * `data-settled` is "false" while it works and "true" after. Tests wait on it instead of sleeping.
 */
export function settle(el: HTMLElement): void {
  el.dataset.settled = 'false';
  void (async () => {
    await document.fonts?.ready;
    await Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished));
    el.dataset.settled = 'true';
  })();
}
