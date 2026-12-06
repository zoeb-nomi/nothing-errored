import { DATASET_URL, LICENCE_URL, REPO_URL, repoIsPublic } from '../config';
import { copy } from '../copy';
import type { Ctx, View } from '../ctx';
import { h } from '../dom';
import { runsPerCell } from '../measures';

export function aboutSection(headingLevel: 'h1' | 'h2' = 'h2', ctx?: Ctx): HTMLElement {
  const a = copy.about;
  const g = ctx?.game.ghosts ?? null;
  const labels = g?.models.map((m) => m.label.replace(/^Claude\s+/, '')) ?? [];
  const runs = g && labels.length ? a.runs(runsPerCell(g), labels) : a.runs(null, []);
  const conversations = ctx?.db.schema.find((t) => t.name === 'conversations')?.rows ?? null;
  const item = (head: string, ...body: (Node | string)[]): HTMLElement =>
    h('div', { class: 'about-item' }, h('h3', { class: 'label' }, head), h('p', {}, ...body));
  return h(
    'section',
    { class: 'about', 'aria-labelledby': 'about-h', id: 'about-section' },
    h(
      headingLevel,
      { id: 'about-h', class: headingLevel === 'h1' ? 'display' : 'h2', tabindex: '-1' },
      a.title,
    ),
    h(
      'div',
      { class: 'about-grid' },
      item(a.whatH, a.whatP(ctx?.game.cases.cases.length ?? 0)),
      item(
        a.dataH,
        a.dataBefore,
        h('a', { href: DATASET_URL, rel: 'noopener' }, a.dataLink),
        a.dataMid,
        h('a', { href: LICENCE_URL, rel: 'noopener' }, a.licenceLink),
        a.dataAfter(conversations),
      ),
      item(a.runsH, runs, ' ', a.footing),
      item(a.cardH, a.cardNote),
      item(a.privacyH, a.privacyP),
      item(
        a.sourceLabel,
        repoIsPublic() ? h('a', { href: REPO_URL, rel: 'noopener' }, a.sourceLink) : a.sourcePending,
      ),
      item(a.noticesLabel, h('a', { href: 'THIRD_PARTY_NOTICES.txt' }, a.noticesLink)),
    ),
    h('p', { class: 'muted small about-credit' }, a.credit),
  );
}

export function renderAbout(ctx: Ctx): View {
  const sec = aboutSection('h1', ctx);
  return { el: sec, focus: sec.querySelector<HTMLElement>('h1') ?? undefined };
}
