// Takes the text out of a Word file, or out of what was copied from Word. This happens
// in the browser: the writer's file is never uploaded.
import { legacyFont, legacyToUnicode, type LegacyFont } from './legacyFonts';

export interface Imported {
  /** From a heading at the top, if there is one. */
  title: string;
  text: string;
  /** The old font the text was typed in, if it had to be changed to Unicode. */
  font: string;
}

interface Format {
  font?: string;
  bold?: boolean;
  italic?: boolean;
  /** Word files have switches of their own for scripts such as Sinhala and Tamil. */
  indicBold?: boolean;
  indicItalic?: boolean;
}

interface Style extends Format {
  base?: string;
  heading?: boolean;
}

interface Piece {
  text: string;
  font?: string;
  bold?: boolean;
  italic?: boolean;
}

// ── The .docx file: a zip archive with XML inside ─────────
async function unzip(data: ArrayBuffer, wanted: string[]): Promise<Record<string, string>> {
  const view = new DataView(data);
  const bytes = new Uint8Array(data);
  let end = data.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This is not a .docx file');

  const parts: Record<string, string> = {};
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    const nameLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    if (wanted.includes(name)) {
      const header = view.getUint32(at + 42, true);
      const from = header + 30 + view.getUint16(header + 26, true) + view.getUint16(header + 28, true);
      const { body } = new Response(bytes.slice(from, from + view.getUint32(at + 20, true)));
      if (!body) throw new Error('This file is empty');
      const packed = view.getUint16(at + 10, true) !== 0;
      parts[name] = await new Response(packed ? body.pipeThrough(new DecompressionStream('deflate-raw')) : body).text();
    }
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return parts;
}

const parse = (xml: string) => new DOMParser().parseFromString(xml, 'application/xml');
const child = (node: Element | undefined, name: string) => node && [...node.children].find((item) => item.localName === name);
const attribute = (node: Element | undefined, name: string) => node && [...node.attributes].find((item) => item.localName === name)?.value;
const isOn = (node: Element | undefined) => (node ? !['0', 'false', 'off'].includes(attribute(node, 'val') ?? '') : undefined);

function readFormat(properties: Element | undefined): Format {
  const fonts = child(properties, 'rFonts');
  // A theme font wins over a named one, and is never one of the old fonts.
  const font = attribute(fonts, 'asciiTheme') ? '' : attribute(fonts, 'ascii') ?? attribute(fonts, 'hAnsi');
  const [bold, italic, indicBold, indicItalic] = ['b', 'i', 'bCs', 'iCs'].map((name) => isOn(child(properties, name)));
  return { font, bold, italic, indicBold, indicItalic };
}

const merge = (base: Format, over: Format): Format => ({
  font: over.font ?? base.font, bold: over.bold ?? base.bold, italic: over.italic ?? base.italic,
  indicBold: over.indicBold ?? base.indicBold, indicItalic: over.indicItalic ?? base.indicItalic,
});

function readStyles(xml: string | undefined) {
  const styles = new Map<string, Style>();
  let defaults: Format = {};
  let normal: string | undefined;
  if (xml) {
    const root = parse(xml).documentElement;
    defaults = readFormat(child(child(child(root, 'docDefaults'), 'rPrDefault'), 'rPr'));
    for (const node of [...root.children].filter((item) => item.localName === 'style')) {
      const id = attribute(node, 'styleId') ?? '';
      styles.set(id, { ...readFormat(child(node, 'rPr')), base: attribute(child(node, 'basedOn'), 'val'), heading: /^(heading \d|title)$/i.test(attribute(child(node, 'name'), 'val') ?? '') });
      if (attribute(node, 'type') === 'paragraph' && attribute(node, 'default') === '1') normal = id;
    }
  }
  const resolve = (id: string | undefined, start: Format, depth = 0): Style => {
    const style = id === undefined ? undefined : styles.get(id);
    if (!style || depth > 10) return start;
    const base = resolve(style.base, start, depth + 1);
    return { ...merge(base, style), heading: style.heading || base.heading };
  };
  return { defaults, normal, resolve };
}

/** In `verse`, every paragraph is a line: that is how people type a poem in Word. */
export async function readDocx(data: ArrayBuffer, verse = false): Promise<Imported> {
  const parts = await unzip(data, ['word/document.xml', 'word/styles.xml']);
  if (!parts['word/document.xml']) throw new Error('This is not a Word file');
  const styles = readStyles(parts['word/styles.xml']);
  const paragraphs: { pieces: Piece[]; heading: boolean }[] = [];

  const readParagraph = (node: Element) => {
    const style = styles.resolve(attribute(child(child(node, 'pPr'), 'pStyle'), 'val') ?? styles.normal, styles.defaults);
    const pieces: Piece[] = [];
    const walk = (parent: Element) => {
      for (const item of parent.children) {
        if (item.localName === 'r') {
          const properties = child(item, 'rPr');
          const format = merge(styles.resolve(attribute(child(properties, 'rStyle'), 'val'), style), readFormat(properties));
          let text = '';
          for (const part of item.children) {
            if (part.localName === 't') text += part.textContent;
            else if (part.localName === 'tab') text += ' ';
            else if (part.localName === 'noBreakHyphen') text += '-';
            else if (part.localName === 'br' && attribute(part, 'type') !== 'page' || part.localName === 'cr') text += '\n';
          }
          const indic = /[\u0b80-\u0dff]/.test(text);
          pieces.push({
            text, font: format.font,
            bold: indic ? format.indicBold ?? format.bold : format.bold,
            italic: indic ? format.indicItalic ?? format.italic : format.italic,
          });
        } else if (['ins', 'moveTo', 'hyperlink', 'smartTag', 'sdt', 'sdtContent', 'fldSimple', 'customXml'].includes(item.localName)) walk(item);
      }
    };
    walk(node);
    paragraphs.push({ pieces, heading: !!style.heading });
  };
  const readBlocks = (parent: Element) => {
    for (const item of parent.children) {
      if (item.localName === 'p') readParagraph(item);
      else if (['tbl', 'tr', 'tc', 'sdt', 'sdtContent', 'ins', 'customXml'].includes(item.localName)) readBlocks(item);
    }
  };
  const body = child(parse(parts['word/document.xml']).documentElement, 'body');
  if (body) readBlocks(body);
  return assemble(paragraphs, verse);
}

// ── Text copied from Word ─────────────────────────────────
const OLD_FONT = /(?:font-family:|face=)[^;}>]*?["'\s:=](?:fm[a-z -]*[a-z]|baa?mini)/i;

/** What was copied, if it was typed in an old font. Otherwise null, and pasting stays as it is. */
export function readOldFontPaste(html: string, verse = false): Imported | null {
  if (!OLD_FONT.test(html)) return null;
  const page = new DOMParser().parseFromString(html, 'text/html');
  const usual = /p\.MsoNormal[^{]*\{[^}]*?font-family:\s*["']?([^"';,}]+)/i.exec(html)?.[1];
  const paragraphs: { pieces: Piece[]; heading: boolean }[] = [{ pieces: [], heading: false }];
  const walk = (parent: Node, font: string | undefined) => {
    for (const node of parent.childNodes) {
      const pieces = paragraphs[paragraphs.length - 1].pieces;
      if (node.nodeType === Node.TEXT_NODE) {
        pieces.push({ text: (node.textContent ?? '').replace(/[ \t\r\n]+/g, ' '), font });
      } else if (node instanceof Element && !['STYLE', 'SCRIPT', 'TITLE'].includes(node.tagName)) {
        if (node.tagName === 'BR') pieces.push({ text: '\n', font });
        const block = /^(P|DIV|H\d|LI|TR|BLOCKQUOTE)$/.test(node.tagName);
        const own = (node as HTMLElement).style?.fontFamily.split(',')[0] || node.getAttribute('face') || undefined;
        if (block) paragraphs.push({ pieces: [], heading: false });
        walk(node, own ?? font);
        if (block) paragraphs.push({ pieces: [], heading: false });
      }
    }
  };
  walk(page.body, usual);
  // An empty line in Word holds a hard space. What holds nothing at all only stood between two tags.
  const found = assemble(paragraphs.filter(({ pieces }) => pieces.some(({ text }) => /[^ \n]/.test(text))), verse);
  return found.font ? found : null;
}

// ── From paragraphs to the text of a chapter ──────────────
const SCENE_BREAK = /^(?:[*–—_#~•❖✦★-]\s*)+$/;

const letters = (pieces: Piece[]) => pieces.reduce((sum, piece) => sum + piece.text.trim().length, 0);

function mark(text: string, sign: string): string {
  const [, before, inner, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text) ?? ['', '', text, ''];
  return inner ? before + sign + inner + sign + after : text;
}

function assemble(paragraphs: { pieces: Piece[]; heading: boolean }[], verse: boolean): Imported {
  const all = paragraphs.flatMap((paragraph) => paragraph.pieces);
  // In some files everything is bold. Then it stresses nothing.
  const stressed = (key: 'bold' | 'italic') => letters(all.filter((piece) => piece[key])) < letters(all) * 0.8;
  const bold = stressed('bold');
  const italic = stressed('italic');
  let font = '';
  let title = '';

  const blocks: string[] = [];
  for (const { pieces, heading } of paragraphs) {
    // A syllable can be split over two pieces, so neighbours that look the same are joined first.
    const joined: { text: string; old: LegacyFont | null; font?: string; bold: boolean; italic: boolean }[] = [];
    for (const piece of pieces) {
      const next = { text: piece.text, old: legacyFont(piece.font), font: piece.font, bold: bold && !heading && !!piece.bold, italic: italic && !heading && !!piece.italic };
      const last = joined[joined.length - 1];
      if (last && last.old === next.old && last.bold === next.bold && last.italic === next.italic) last.text += next.text;
      else joined.push(next);
    }
    let block = '';
    for (const piece of joined) {
      let text = piece.text.replace(/\u00a0/g, ' ');
      if (piece.old && text.trim()) {
        font ||= (piece.font ?? '').replace(/["']/g, '').trim();
        text = legacyToUnicode(text, piece.old);
      }
      if (piece.italic) text = mark(text, '*');
      if (piece.bold) text = mark(text, '**');
      block += text;
    }
    block = block.split('\n').map((line) => line.trim()).join('\n').trim();
    if (SCENE_BREAK.test(block)) blocks.push('', '---', '');
    else if (heading && !title && !blocks.some(Boolean)) title = block.replace(/\n/g, ' ');
    else if (heading) blocks.push('', block && `## ${block.replace(/\n/g, ' ')}`, '');
    else blocks.push(block);
  }
  // Somebody who breaks lines inside a paragraph makes each verse a paragraph.
  const lines = verse && !blocks.some((block) => block.includes('\n'));
  const text = lines ? blocks.join('\n').replace(/\n{3,}/g, '\n\n').trim() : blocks.filter(Boolean).join('\n\n');
  return { title, text, font };
}
