import { REPO_URL, repoIsPublic } from '../config';
import { copy } from '../copy';
import type { View } from '../ctx';
import { h } from '../dom';

export function aboutSection(headingLevel: 'h1' | 'h2' = 'h2'): HTMLElement {
  const a = copy.about;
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
      a.sections.map((s) =>
        h('div', { class: 'about-item' }, h('h3', { class: 'label' }, s.h), h('p', {}, s.p)),
      ),
      h(
        'div',
        { class: 'about-item' },
        h('h3', { class: 'label' }, a.sourceLabel),
        repoIsPublic()
          ? h('p', {}, h('a', { href: REPO_URL, rel: 'noopener' }, a.sourceLink))
          : h('p', {}, a.sourcePending),
      ),
    ),
  );
}

export function renderAbout(): View {
  const sec = aboutSection('h1');
  return { el: sec, focus: sec.querySelector<HTMLElement>('h1') ?? undefined };
}
