// A line from a story, or a whole poem, as a picture for a status or a post. It is drawn
// on the reader's device in the colours of an ola leaf, with a lotus border.
export const QUOTE_WIDTH = 1080;
export const QUOTE_HEIGHT = 1350;
/** As tall as the screen of a phone, for a poem with many lines. */
const TALLEST = 1920;
const MARGIN = 110;
/** What the border, the title and the name take. */
const FRAME = 520;
const LINE = 1.55;
/** The space between two verses, in lines. */
const GAP = 0.6;
const LEAF = '#eedfbd';
const INK = '#3a2715';
const LAC = '#8a2417';
const GOLD = '#c98f1e';

interface Quote {
  text: string;
  title: string;
  author: string;
  /** Font family lists, as the page itself uses them. */
  textFont: string;
  titleFont: string;
}

/** Breaks lines that are too wide. An empty line stands for the space between two verses. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const row of text.trim().split('\n')) {
    let line = '';
    for (const word of row.split(/\s+/).filter(Boolean)) {
      const longer = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(longer).width > width) { lines.push(line); line = word; } else line = longer;
    }
    if (line || lines[lines.length - 1]) lines.push(line);
  }
  return lines;
}

/** As large as fits: a short line fills the leaf, a long poem gets a taller one. */
export function layOut(ctx: CanvasRenderingContext2D, text: string, font: string) {
  const width = QUOTE_WIDTH - 2 * MARGIN;
  const attempt = (height: number, smallest: number) => {
    for (let size = 76; size >= smallest; size -= 2) {
      ctx.font = `${size}px ${font}`;
      const lines = wrap(ctx, text, width);
      const tall = lines.reduce((sum, line) => sum + (line ? 1 : GAP), 0) * size * LINE;
      if (tall <= height - FRAME && lines.every((line) => ctx.measureText(line).width <= width)) return { size, lines, tall, height };
    }
    return null;
  };
  return attempt(QUOTE_HEIGHT, 40) ?? attempt(TALLEST, 24) ?? { size: 24, lines: wrap(ctx, text, width), tall: TALLEST - FRAME, height: TALLEST };
}

const MAX_LINES = 26;
const MAX_LETTERS = 900;

/** Whether a whole text, given as the HTML the site stores, still reads well in one picture. */
export function fitsPicture(html: string): boolean {
  const lines = html.match(/<br|<\/(?:p|h\d|li|blockquote)>/g)?.length ?? 0;
  return lines <= MAX_LINES && html.replace(/<[^>]*>/g, '').length <= MAX_LETTERS;
}

function lotusBorder(ctx: CanvasRenderingContext2D, y: number, up: number) {
  const step = QUOTE_WIDTH / 12;
  const petal = (x: number, w: number, h: number) => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x - w, y - up * h * 0.45, x - w * 0.35, y - up * h * 0.8, x, y - up * h);
    ctx.bezierCurveTo(x + w * 0.35, y - up * h * 0.8, x + w, y - up * h * 0.45, x, y);
    ctx.fill();
  };
  ctx.fillStyle = GOLD;
  for (let i = 0; i <= 12; i++) petal(i * step, step * 0.42, 58);
  ctx.fillStyle = LAC;
  for (let i = 0; i < 12; i++) petal((i + 0.5) * step, step * 0.55, 92);
}

export async function drawQuote(canvas: HTMLCanvasElement, { text, title, author, textFont, titleFont }: Quote): Promise<void> {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  // Without this a script whose font is still on its way is drawn in a fallback.
  await Promise.allSettled([
    document.fonts?.load(`48px ${textFont}`, text),
    document.fonts?.load(`800 44px ${titleFont}`, title + author),
  ]);

  const { size, lines, tall, height } = layOut(ctx, text, textFont);
  canvas.height = height; // this also clears it
  ctx.fillStyle = LEAF;
  ctx.fillRect(0, 0, QUOTE_WIDTH, height);
  lotusBorder(ctx, 0, -1);
  lotusBorder(ctx, height, 1);

  ctx.font = `${size}px ${textFont}`;
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lineHeight = size * LINE;
  let y = 170 + (height - FRAME - tall) / 2 + lineHeight / 2;
  for (const line of lines) {
    if (line) ctx.fillText(line, QUOTE_WIDTH / 2, y);
    y += line ? lineHeight : lineHeight * GAP;
  }

  const width = QUOTE_WIDTH - 2 * MARGIN;
  ctx.fillStyle = LAC;
  ctx.fillRect(QUOTE_WIDTH / 2 - 40, height - 318, 80, 5);
  ctx.font = `800 46px ${titleFont}`;
  ctx.fillText(title, QUOTE_WIDTH / 2, height - 262, width);
  ctx.fillStyle = INK;
  ctx.font = `34px ${textFont}`;
  ctx.fillText(author, QUOTE_WIDTH / 2, height - 205, width);
  ctx.globalAlpha = 0.7;
  ctx.font = `28px ${textFont}`;
  ctx.fillText(window.location.host, QUOTE_WIDTH / 2, height - 150, width);
  ctx.globalAlpha = 1;
}
