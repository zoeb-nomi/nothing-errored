import {
  buildCard,
  type CardFormat,
  canvasToBlob,
  cardText,
  drawCard,
  FORMAT_SIZE,
  loadCardFonts,
} from '../card';
import { copy } from '../copy';
import type { Ctx, View } from '../ctx';
import { announce, h } from '../dom';
import { routeToHash } from '../state';
import { aboutSection } from './about';

export function renderCard(ctx: Ctx): View {
  const data = buildCard(ctx.game.cases.cases, ctx.progress(), ctx.game.ghosts);
  const url = `${location.origin}${location.pathname}`;
  const text = cardText(data, url);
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
    drawCard(canvas, data, format, url);
  }
  void draw();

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
    rows: '9',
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
      h('div', { class: 'card-preview' }, canvas),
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
    aboutSection(),
  );
  return { el, focus: title };
}
