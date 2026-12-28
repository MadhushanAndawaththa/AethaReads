// Machine translation in the reader's browser, on request only. It uses Google's
// public endpoint, which has no guarantee of availability: callers must handle failure.
import { LOCALES, type Locale } from './i18n';
import { paragraphs } from './paragraphs';
import { sanitizeChapterHtml } from './security';
import type { NovelLanguage } from './types';

export type TranslationLang = 'original' | Locale;

export const translationTargets = (source: NovelLanguage): Locale[] => LOCALES.filter((code) => code !== source);

const PARALLEL = 4;
const LETTERS_AT_ONCE = 1_800;

async function ask(lines: string[], from: string, target: Locale): Promise<string[]> {
  const res = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=${from}&tl=${target}&dt=t`, {
    method: 'POST', body: new URLSearchParams({ q: lines.join('\n') }),
  });
  if (!res.ok) throw new Error('Translation failed');
  const [sentences] = await res.json() as [[string | null][] | null];
  const answer = (sentences ?? []).map(([text]) => text ?? '').join('').split('\n');
  if (lines.length === 1) return [answer.join(' ')];
  if (answer.length === lines.length) return answer;
  // Lines ran into each other. One at a time they cannot.
  const single: string[] = [];
  for (const line of lines) single.push(...await ask([line], from, target));
  return single;
}

/** Turns a paragraph into plain lines, where <br> parts them: poems and dialogue live from where a line ends. */
function toLines(block: HTMLElement): Text[] {
  block.querySelectorAll('br').forEach((br) => br.replaceWith('\u2028'));
  const lines = (block.textContent ?? '').split('\u2028').map((line) => document.createTextNode(line.replace(/\s+/g, ' ').trim()));
  block.replaceChildren(...lines.flatMap((line, i) => (i ? [document.createElement('br'), line] : [line])));
  return lines.filter((line) => line.data);
}

export async function translateHtml(html: string, source: NovelLanguage, target: Locale): Promise<string> {
  const { body } = new DOMParser().parseFromString(sanitizeChapterHtml(html), 'text/html');
  const from = source === 'bilingual' ? 'auto' : source;

  // Many lines in one request: a chapter in a hundred requests would be slow, and soon refused.
  const batches: Text[][] = [];
  let letters = Infinity;
  for (const line of paragraphs(body).flatMap(toLines)) {
    letters += line.length;
    if (letters > LETTERS_AT_ONCE) {
      batches.push([]);
      letters = line.length;
    }
    batches[batches.length - 1].push(line);
  }

  for (let i = 0; i < batches.length; i += PARALLEL) {
    await Promise.all(batches.slice(i, i + PARALLEL).map(async (batch) => {
      const answer = await ask(batch.map((line) => line.data), from, target);
      batch.forEach((line, n) => { line.data = answer[n].trim(); });
    }));
  }
  return sanitizeChapterHtml(body.innerHTML);
}
