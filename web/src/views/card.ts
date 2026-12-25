import {
  buildCard,
  type CardFormat,
  canvasToBlob,
  cardLines,
  cardText,
  drawCard,
  FORMAT_SIZE,
  loadCardFonts,
} from '../card';
import { SITE_URL, siteIsSet } from '../config';
import { copy } from '../copy';
import type { Ctx, View } from '../ctx';
import { announce, h } from '../dom';
import { routeToHash } from '../state';
import { aboutSection } from './about';

export function renderCard(ctx: Ctx): View {
  const site = siteIsSet() ? SITE_URL : `${location.host}${location.pathname}`;
  const data = buildCard(ctx.game.cases.cases, ctx.progress(), ctx.game.ghosts, site);
  const text = cardText(data);
  let format: CardFormat = window.matchMedia('(max-width: 700px)').matches ? 'tall' : 'wide';

  const canvas = h('canvas', {
    class: 'card-canvas',
    role: 'img',
    'aria-label': copy.card.previewLabel(text.replace(/\n+/g, ' ')),
    'data-testid': 'card-canvas',
  });
  const msg = h('p', { class: 'msg', role: 'status', 'data-testid': 'card-msg' });

  async function draw(): Promise<void> {
    await loadCardFonts().catch(() => undefined);
    drawCard(canvas, data, format);
  }
  void draw();

  // On a phone the preview is real text laid out for the screen; the saved image is drawn separately.
  const lines = cardLines(data);
  const measureLines = lines.slice(0, -1);
  const html = h(
    'div',
    { class: 'card-html', 'data-testid': 'card-html' },
    h('div', { class: 'ch-top mono' }, h('span', {}, 'Nothing Errored'), h('span', {}, 'A SQL mystery')),
    h(
      'div',
      { class: 'ch-head' },
      h('span', { class: 'ch-rule', 'aria-hidden': 'true' }),
      h(
        'p',
        { class: 'ch-big' },
        h('b', {}, `${data.solved} of ${data.total}`),
        ' ',
        h('span', {}, 'cases solved'),
      ),
    ),
    h('p', { class: 'ch-sub mono' }, copy.card.sub(data.without, data.withHints)),
    h(
      'div',
      { class: 'ch-measures' },
      measureLines.map((l) => h('p', {}, l)),
    ),
    h('p', { class: 'ch-foot' }, lines[lines.length - 1]),
    h('p', { class: 'ch-site mono' }, `${copy.card.name}, ${data.site}`),
  );

  const mkFmt = (f: CardFormat, label: string): HTMLButtonElement => {
    const b = h(
      'button',
      { type: 'button', class: 'seg', 'aria-pressed': String(f === format), 'data-format': f },
      label,
    );
    b.addEventListener('click', () => {
      format = f;
      for (const x of el.querySelectorAll<HTMLButtonElement>('.seg'))
        x.setAttribute('aria-pressed', String(x.dataset.format === f));
      canvas.style.aspectRatio = `${FORMAT_SIZE[f].w} / ${FORMAT_SIZE[f].h}`;
      void draw();
    });
    return b;
  };

  const copyBtn = h(
    'button',
    { type: 'button', class: 'btn primary', 'data-testid': 'copy' },
    copy.card.copy,
  );
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text);
      msg.textContent = copy.card.copied;
    } catch {
      msg.textContent = copy.card.copyFailed;
      area.focus();
      area.select();
    }
    announce(msg.textContent ?? '');
  });
  const saveBtn = h('button', { type: 'button', class: 'btn ghost', 'data-testid': 'save' }, copy.card.save);
  saveBtn.addEventListener('click', async () => {
    await draw();
    const blob = await canvasToBlob(canvas);
    if (!blob) {
      msg.textContent = copy.card.saveFailed;
      return;
    }
    const a = h('a', { href: URL.createObjectURL(blob), download: `nothing-errored-${format}.png` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    msg.textContent = copy.card.saved;
    announce(copy.card.saved);
  });

  const area = h('textarea', {
    class: 'textcopy mono',
    readonly: true,
    rows: '8',
    id: 'card-text',
    'aria-labelledby': 'card-text-l',
  });
  area.value = text;

  canvas.style.aspectRatio = `${FORMAT_SIZE[format].w} / ${FORMAT_SIZE[format].h}`;
  const title = h('h1', { class: 'display', tabindex: '-1' }, copy.card.title);
  const el = h(
    'div',
    { class: 'cardview' },
    h(
      'header',
      { class: 'page-head' },
      h('p', { class: 'kicker' }, copy.card.kicker),
      title,
      h(
        'p',
        { class: 'lede' },
        `${copy.card.headline(data.solved, data.total)}. ${copy.card.sub(data.without, data.withHints)}`,
      ),
    ),
    h(
      'div',
      { class: 'card-grid' },
      h('div', { class: 'card-preview' }, canvas, html),
      h(
        'div',
        { class: 'card-side' },
        h(
          'div',
          { class: 'seg-group', role: 'group', 'aria-label': copy.card.formatLabel },
          mkFmt('wide', copy.card.formatWide),
          mkFmt('tall', copy.card.formatTall),
        ),
        h('div', { class: 'actions' }, copyBtn, saveBtn),
        msg,
        h('label', { id: 'card-text-l', for: 'card-text', class: 'label' }, copy.card.textTitle),
        area,
        h('p', {}, h('a', { class: 'tl', href: routeToHash({ name: 'cold' }) }, copy.card.top)),
      ),
    ),
    aboutSection('h2', ctx),
  );
  return { el, focus: title };
}
