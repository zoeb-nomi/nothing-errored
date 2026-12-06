/** The result card: its content as data, as plain text, and drawn onto a canvas. */
import { copy } from './copy';
import { type CaseDef, DEFAULT_N, type Ghosts } from './data';
import { caseOf, type Progress, summary } from './state';

export type YouState = 'solved' | 'solved_hints' | 'missed';
export interface CardRow {
  n: number;
  title: string;
  you: YouState;
  cells: { model: string; k: number; n: number }[];
}
export interface CardData {
  solved: number;
  total: number;
  without: number;
  withHints: number;
  nPerCell: number;
  models: string[];
  rows: CardRow[];
}

export const shortModel = (label: string): string => label.replace(/^Claude\s+/i, '');
const firstWord = (label: string): string => shortModel(label).split(' ')[0] ?? label;

export function buildCard(cases: CaseDef[], p: Progress, ghosts: Ghosts | null): CardData {
  const ids = cases.map((c) => c.id);
  const s = summary(p, ids);
  const models = ghosts?.models ?? [];
  const nPerCell = ghosts?.n_per_cell ?? DEFAULT_N;
  const rows: CardRow[] = cases.map((c, i) => {
    const cp = caseOf(p, c.id);
    const you: YouState = cp.status === 'solved' ? (cp.hints > 0 ? 'solved_hints' : 'solved') : 'missed';
    const cells = models.flatMap((m) => {
      const cell = ghosts?.cases[c.id]?.[m.id];
      return cell ? [{ model: shortModel(m.label), k: cell.first_correct, n: cell.n }] : [];
    });
    return { n: i + 1, title: c.title, you, cells };
  });
  return {
    solved: s.solved,
    total: s.total,
    without: s.withoutHints,
    withHints: s.withHints,
    nPerCell,
    models: models.map((m) => shortModel(m.label)),
    rows,
  };
}

export const youText = (y: YouState): string =>
  y === 'solved'
    ? copy.card.youSolved
    : y === 'solved_hints'
      ? copy.card.youSolvedHints
      : copy.card.youMissed;
const youShort = (y: YouState): string =>
  y === 'solved' ? copy.card.youSolved : y === 'solved_hints' ? copy.card.youHintsShort : copy.card.youMissed;

/** Plain text for "copy as text". */
export function cardText(d: CardData, url: string): string {
  const lines: string[] = [copy.card.textHeadline(d.solved, d.total, d.without), ''];
  const hasModels = d.rows.some((r) => r.cells.length > 0);
  for (const r of d.rows) {
    const models = r.cells.map((c) => `${c.model} ${c.k}/${c.n}`).join(', ');
    lines.push(copy.card.textCaseLine(r.n, r.title, youText(r.you), models));
  }
  lines.push('');
  if (hasModels) lines.push(copy.card.textModelsHeader(d.nPerCell));
  else lines.push(copy.card.noModels);
  lines.push(copy.card.textFooter(d.nPerCell, url));
  return lines.join('\n');
}

// ------------------------------------------------------------------ canvas

export type CardFormat = 'wide' | 'tall';
export const FORMAT_SIZE: Record<CardFormat, { w: number; h: number }> = {
  wide: { w: 1200, h: 675 },
  tall: { w: 1080, h: 1350 },
};

const C = {
  bg: '#0f0e0d',
  sunk: '#151412',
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
    document.fonts.load(`500 24px ${SANS}`),
    document.fonts.load(`400 24px ${SANS}`),
    document.fonts.load(`400 24px ${MONO}`),
    document.fonts.load(`500 24px ${MONO}`),
  ]);
}

function ellipsize(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}...`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}...`;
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

/** Draws the card. Fonts should be loaded first (loadCardFonts). One red line: the rule beside the headline. */
export function drawCard(canvas: HTMLCanvasElement, d: CardData, format: CardFormat, url: string): void {
  const { w, h } = FORMAT_SIZE[format];
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const tall = format === 'tall';
  const pad = tall ? 72 : 64;
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = 'alphabetic';

  // top bar
  ctx.font = `500 ${tall ? 24 : 20}px ${MONO}`;
  ctx.fillStyle = C.ink2;
  ctx.textAlign = 'left';
  ctx.fillText('NOTHING ERRORED', pad, pad + 8);
  ctx.textAlign = 'right';
  ctx.fillStyle = C.ink3;
  ctx.fillText('A SQL MYSTERY', w - pad, pad + 8);
  ctx.textAlign = 'left';
  ctx.fillStyle = C.rule2;
  ctx.fillRect(pad, pad + 28, w - pad * 2, 1);

  // headline with the one red line
  const headTop = pad + (tall ? 90 : 62);
  const headSize = tall ? 150 : 108;
  ctx.fillStyle = C.red;
  ctx.fillRect(pad, headTop, 6, headSize * 0.86);
  ctx.fillStyle = C.ink;
  ctx.font = `400 ${headSize}px ${SERIF}`;
  const big = `${d.solved} of ${d.total}`;
  ctx.fillText(big, pad + 30, headTop + headSize * 0.78);
  const bigW = ctx.measureText(big).width;
  ctx.font = `400 ${tall ? 54 : 40}px ${SERIF}`;
  ctx.fillStyle = C.ink2;
  ctx.fillText('cases solved', pad + 30 + bigW + 20, headTop + headSize * 0.78);
  ctx.font = `400 ${tall ? 26 : 20}px ${MONO}`;
  ctx.fillStyle = C.ink3;
  ctx.fillText(copy.card.sub(d.without, d.withHints), pad + 30, headTop + headSize * 0.78 + (tall ? 50 : 40));

  // table
  const hasModels = d.models.length > 0;
  const tableTop = headTop + headSize + (tall ? 70 : 56);
  const footH = tall ? 190 : 118;
  const tableBottom = h - pad - footH;
  const rowH = Math.min(
    tall ? 150 : 62,
    (tableBottom - tableTop - (tall ? 56 : 40)) / Math.max(1, d.rows.length),
  );
  const inner = w - pad * 2;
  const colYou = tall ? 0.4 : 0.37;
  const colModelsStart = tall ? 0.66 : 0.6;
  const modelCols = Math.max(1, d.models.length);
  const modelW = (inner * (1 - colModelsStart)) / modelCols;
  const small = tall ? 22 : 17;

  ctx.font = `500 ${small}px ${MONO}`;
  ctx.fillStyle = C.ink3;
  ctx.fillText('CASE', pad, tableTop);
  ctx.fillText(copy.card.youHeader.toUpperCase(), pad + inner * colYou, tableTop);
  d.models.forEach((m, i) => {
    ctx.fillText(
      ellipsize(ctx, firstWord(m).toUpperCase(), modelW - 8),
      pad + inner * colModelsStart + i * modelW,
      tableTop,
    );
  });
  ctx.fillStyle = C.rule2;
  ctx.fillRect(pad, tableTop + 14, inner, 1);

  d.rows.forEach((r, i) => {
    const y = tableTop + 14 + rowH * (i + 1) - rowH * 0.34;
    ctx.font = `400 ${tall ? 30 : 24}px ${SANS}`;
    ctx.fillStyle = C.ink;
    ctx.fillText(ellipsize(ctx, `${r.n}  ${r.title}`, inner * colYou - 16), pad, y);
    // you: a square plus a word, so the state is not colour alone
    const sx = pad + inner * colYou;
    const sq = tall ? 20 : 15;
    ctx.strokeStyle = C.ink2;
    ctx.fillStyle = C.ink2;
    ctx.lineWidth = 2;
    if (r.you === 'missed') ctx.strokeRect(sx + 1, y - sq + 2, sq - 2, sq - 2);
    else ctx.fillRect(sx, y - sq + 1, sq, sq);
    ctx.font = `400 ${tall ? 22 : 18}px ${MONO}`;
    ctx.fillStyle = C.ink2;
    ctx.fillText(
      ellipsize(ctx, youShort(r.you), inner * (colModelsStart - colYou) - sq - 24),
      sx + sq + 10,
      y,
    );
    r.cells.forEach((c, j) => {
      ctx.font = `500 ${tall ? 30 : 24}px ${MONO}`;
      ctx.fillStyle = C.ink;
      ctx.fillText(`${c.k}/${c.n}`, pad + inner * colModelsStart + j * modelW, y);
    });
    ctx.fillStyle = C.rule;
    ctx.fillRect(pad, tableTop + 14 + rowH * (i + 1) + 2, inner, 1);
  });

  // footer lines
  let fy = h - pad - footH + (tall ? 56 : 34);
  ctx.fillStyle = C.ink2;
  ctx.font = `400 ${tall ? 26 : 20}px ${SANS}`;
  const lead = hasModels ? copy.card.modelsLine(d.nPerCell) : copy.card.noModels;
  for (const line of wrap(ctx, lead, inner)) {
    ctx.fillText(line, pad, fy);
    fy += tall ? 36 : 28;
  }
  ctx.fillStyle = C.ink;
  ctx.font = `500 ${tall ? 26 : 20}px ${SANS}`;
  ctx.fillText(copy.card.harness(d.nPerCell), pad, fy + 4);
  ctx.fillStyle = C.ink3;
  ctx.font = `400 ${tall ? 22 : 17}px ${MONO}`;
  const foot = `${copy.card.synthetic}  ${url.replace(/^https?:\/\//, '')}`;
  ctx.fillText(ellipsize(ctx, foot, inner), pad, h - pad + (tall ? 0 : 6));
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((res) => canvas.toBlob((b) => res(b), 'image/png'));
}
