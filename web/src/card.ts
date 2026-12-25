/** The result card: its content as data, as plain text, and drawn onto a canvas for the saved image. */
import { copy } from './copy';
import type { CaseDef, Ghosts } from './data';
import { cardMeasures } from './measures';
import { type Progress, summary } from './state';

export interface CardData {
  solved: number;
  total: number;
  without: number;
  withHints: number;
  /** Null when no model runs are recorded. */
  told: string | null;
  toldNothing: string | null;
  harness: string;
  hasRuns: boolean;
  /** The site address shown on the card, without a protocol. */
  site: string;
}

export function buildCard(cases: CaseDef[], p: Progress, ghosts: Ghosts | null, site: string): CardData {
  const s = summary(
    p,
    cases.map((c) => c.id),
  );
  const m = cardMeasures(ghosts);
  return {
    solved: s.solved,
    total: s.total,
    without: s.withoutHints,
    withHints: s.withHints,
    told: m.told,
    toldNothing: m.toldNothing,
    harness: m.harness,
    hasRuns: m.hasRuns,
    site: site.replace(/^https?:\/\//, ''),
  };
}

/** The lines under the headline, in order: the two measurements (or the notice), the harness line, the synthetic note. */
export function cardLines(d: CardData): string[] {
  const measures = [d.toldNothing, d.told].filter((x): x is string => x !== null);
  return [...(measures.length ? measures : [copy.card.noModels]), `${d.harness}. ${copy.card.synthetic}`];
}

/** Plain text for "copy as text". */
export function cardText(d: CardData): string {
  return [
    copy.card.textHeadline(d.solved, d.total, d.without),
    ...cardLines(d),
    `${copy.card.name}, ${d.site}`,
  ].join('\n');
}

// ------------------------------------------------------------------ canvas

export type CardFormat = 'wide' | 'tall';
export const FORMAT_SIZE: Record<CardFormat, { w: number; h: number }> = {
  wide: { w: 1200, h: 675 },
  tall: { w: 1080, h: 1350 },
};

const C = {
  bg: '#0f0e0d',
  ink: '#f3eee4',
  ink2: '#cac3b5',
  ink3: '#9a9386',
  rule: '#2b2824',
  rule2: '#433f38',
  red: '#e5463a',
};
const SERIF = '"Instrument Serif", Georgia, serif';
const SANS = '"IBM Plex Sans", system-ui, sans-serif';
const MONO = '"IBM Plex Mono", ui-monospace, monospace';

export async function loadCardFonts(): Promise<void> {
  if (!document.fonts) return;
  await Promise.all([
    document.fonts.load(`96px ${SERIF}`),
    document.fonts.load(`400 24px ${SANS}`),
    document.fonts.load(`500 24px ${SANS}`),
    document.fonts.load(`400 24px ${MONO}`),
    document.fonts.load(`500 24px ${MONO}`),
  ]);
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const t = line ? `${line} ${word}` : word;
    if (ctx.measureText(t).width > max && line) {
      out.push(line);
      line = word;
    } else line = t;
  }
  if (line) out.push(line);
  return out;
}

/** Draws the card. The one red line is the rule beside the headline. */
export function drawCard(canvas: HTMLCanvasElement, d: CardData, format: CardFormat): void {
  const { w, h } = FORMAT_SIZE[format];
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const tall = format === 'tall';
  const pad = tall ? 80 : 64;
  const inner = w - pad * 2;
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  ctx.font = `500 ${tall ? 24 : 20}px ${MONO}`;
  ctx.fillStyle = C.ink2;
  ctx.fillText('NOTHING ERRORED', pad, pad + 8);
  ctx.textAlign = 'right';
  ctx.fillStyle = C.ink3;
  ctx.fillText('A SQL MYSTERY', w - pad, pad + 8);
  ctx.textAlign = 'left';
  ctx.fillStyle = C.rule2;
  ctx.fillRect(pad, pad + 28, inner, 1);

  const headTop = pad + (tall ? 110 : 66);
  const headSize = tall ? 170 : 116;
  ctx.fillStyle = C.red;
  ctx.fillRect(pad, headTop, 6, headSize * 0.84);
  ctx.fillStyle = C.ink;
  ctx.font = `400 ${headSize}px ${SERIF}`;
  const big = `${d.solved} of ${d.total}`;
  const base = headTop + headSize * 0.76;
  ctx.fillText(big, pad + 32, base);
  const bigW = ctx.measureText(big).width;
  ctx.font = `400 ${tall ? 60 : 42}px ${SERIF}`;
  ctx.fillStyle = C.ink2;
  ctx.fillText('cases solved', pad + 32 + bigW + 22, base);
  ctx.font = `400 ${tall ? 26 : 20}px ${MONO}`;
  ctx.fillStyle = C.ink3;
  ctx.fillText(copy.card.sub(d.without, d.withHints), pad + 34, base + (tall ? 58 : 44));

  // the measurements
  let y = base + (tall ? 190 : 134);
  ctx.fillStyle = C.rule2;
  ctx.fillRect(pad, y - (tall ? 76 : 56), inner, 1);
  const lines = cardLines(d);
  const measures = d.hasRuns ? lines.slice(0, -1) : [];
  const size = tall ? 40 : 31;
  ctx.font = `500 ${size}px ${SANS}`;
  ctx.fillStyle = C.ink;
  for (const m of measures.length ? measures : lines.slice(0, -1)) {
    for (const part of wrap(ctx, m, inner)) {
      ctx.fillText(part, pad, y);
      y += size * 1.35;
    }
    y += size * 0.45;
  }

  // footer
  const fy = h - pad;
  ctx.font = `400 ${tall ? 26 : 20}px ${SANS}`;
  ctx.fillStyle = C.ink2;
  const foot = lines[lines.length - 1] ?? '';
  const footLines = wrap(ctx, foot, inner);
  let yy = fy - (tall ? 40 : 30) - (footLines.length - 1) * (tall ? 34 : 26);
  for (const part of footLines) {
    ctx.fillText(part, pad, yy);
    yy += tall ? 34 : 26;
  }
  ctx.font = `500 ${tall ? 24 : 18}px ${MONO}`;
  ctx.fillStyle = C.ink3;
  ctx.fillText(`${copy.card.name}, ${d.site}`, pad, fy);
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((res) => canvas.toBlob((b) => res(b), 'image/png'));
}
