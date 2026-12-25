import './style.css';
import { STORAGE_KEY } from './config';
import { copy } from './copy';
import type { Ctx, Session, View } from './ctx';
import { loadGame } from './data';
import { GameDb } from './db';
import { h, settle } from './dom';
import {
  clearProgress,
  loadProgress,
  type Progress,
  type Route,
  resolveRoute,
  routeToHash,
  saveProgress,
} from './state';
import { renderAbout } from './views/about';
import { renderAudit } from './views/audit';
import { renderCard } from './views/card';
import { renderCase } from './views/case';
import { renderCold } from './views/cold';
import { renderList } from './views/list';
import { renderReveal } from './views/reveal';

const store: Storage | null = (() => {
  try {
    const s = window.localStorage;
    s.getItem(STORAGE_KEY);
    return s;
  } catch {
    return null;
  }
})();

const app = document.getElementById('app')!;

function shell(): { main: HTMLElement; nav: HTMLElement } {
  const nav = h('nav', { class: 'nav', 'aria-label': copy.nav.primary });
  const header = h(
    'header',
    { class: 'site-head' },
    h(
      'div',
      { class: 'bar' },
      h(
        'a',
        { class: 'brand', href: routeToHash({ name: 'cold' }) },
        h('span', { class: 'brand-mark', 'aria-hidden': 'true' }),
        h('span', { class: 'brand-name' }, copy.siteName),
      ),
      nav,
    ),
  );
  const main = h('main', { id: 'main', tabindex: '-1' });
  const footer = h(
    'footer',
    { class: 'site-foot' },
    h('div', { class: 'bar mono' }, h('span', {}, copy.footer.synthetic), h('span', {}, copy.footer.credit)),
  );
  app.replaceChildren(header, main, footer);
  return { main, nav };
}

function failurePanel(title: string, detail: string, hint: string = copy.crashedHint): HTMLElement {
  return h(
    'div',
    { class: 'boot', role: 'alert' },
    h('h1', { class: 'display' }, title),
    h('p', { class: 'muted' }, hint),
    h('p', {}, h('a', { href: '#start', onclick: () => location.reload() }, copy.crashedReload)),
    h('pre', { class: 'mono small' }, detail.slice(0, 400)),
  );
}

async function boot(): Promise<void> {
  app.replaceChildren(h('p', { class: 'boot mono', role: 'status' }, copy.loading));
  let game: Awaited<ReturnType<typeof loadGame>>;
  let db: GameDb;
  try {
    game = await loadGame();
    db = await GameDb.open(game.db);
  } catch (e) {
    app.replaceChildren(failurePanel(copy.loadFailed, String(e), copy.loadFailedHint));
    return;
  }

  let progress: Progress = loadProgress(store);
  const session: Session = { history: new Map(), drafts: new Map(), lastOk: new Map() };
  const ids = game.cases.cases.map((c) => c.id);
  const { main, nav } = shell();
  let current: View | null = null;
  let currentKey = '';
  let first = true;

  const ctx: Ctx = {
    game,
    db,
    session,
    progress: () => progress,
    update: (fn) => {
      progress = fn(progress);
      saveProgress(store, progress);
      renderNav();
    },
    reset: () => {
      clearProgress(store);
      progress = loadProgress(null);
      session.history.clear();
      session.drafts.clear();
      session.lastOk.clear();
      renderNav();
      location.hash = routeToHash({ name: 'cold' });
      render(true);
    },
    go: (r: Route) => {
      location.hash = routeToHash(r);
    },
  };

  function renderNav(): void {
    const route = resolveRoute(location.hash, progress, ids, !!game.ghosts?.audit);
    const items: [string, string, boolean][] = [
      [
        copy.nav.cases,
        routeToHash({ name: 'list' }),
        route.name === 'list' || route.name === 'case' || route.name === 'reveal',
      ],
      [copy.nav.about, routeToHash({ name: 'about' }), route.name === 'about'],
    ];
    nav.replaceChildren(
      ...items.map(([label, href, on]) => h('a', { href, 'aria-current': on ? 'page' : null }, label)),
    );
  }

  function render(force = false): void {
    try {
      draw(force);
    } catch (e) {
      current = null;
      currentKey = '';
      main.replaceChildren(failurePanel(copy.crashed, String(e)));
      main.focus();
    }
  }

  function draw(force: boolean): void {
    const route = resolveRoute(location.hash, progress, ids, !!game.ghosts?.audit);
    const canonical = routeToHash(route);
    // A typed hash the rules do not allow (an unearned reveal or card) is rewritten to the route it resolved to.
    if (location.hash !== '' && location.hash !== canonical) {
      history.replaceState(null, '', canonical);
    }
    const key = canonical;
    if (!force && key === currentKey) return;
    currentKey = key;
    current?.destroy?.();
    let view: View;
    switch (route.name) {
      case 'cold':
        view = renderCold(ctx);
        break;
      case 'list':
        view = renderList(ctx);
        break;
      case 'case':
        view = renderCase(ctx, route.id);
        break;
      case 'reveal':
        view = renderReveal(ctx, route.id);
        break;
      case 'audit':
        view = renderAudit(ctx);
        break;
      case 'card':
        view = renderCard(ctx);
        break;
      case 'about':
        view = renderAbout(ctx);
        break;
    }
    current = view;
    main.replaceChildren(view.el);
    settle(main);
    renderNav();
    document.title =
      route.name === 'case'
        ? `${game.cases.cases.find((c) => c.id === route.id)?.title ?? ''} | ${copy.siteName}`
        : copy.htmlTitle;
    window.scrollTo(0, 0);
    if (!first) view.focus?.focus({ preventScroll: true });
    first = false;
  }

  window.addEventListener('hashchange', () => render());
  render();
  document.documentElement.dataset.ready = 'true';
}

void boot();
