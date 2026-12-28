// Reading aloud with the voices of the reader's own device. That costs no data, no
// money and no server, and it knows Sinhala and Tamil on most phones.
import { LOCALES, type Locale } from './i18n';

export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

/** The language most letters of a text belong to, or null when it has no letters. */
export function languageOf(text: string): Locale | null {
  const count = (letters: RegExp) => text.match(letters)?.length ?? 0;
  const counts: Record<Locale, number> = { en: count(/[a-z]/gi), si: count(/[\u0d80-\u0dff]/g), ta: count(/[\u0b80-\u0bff]/g) };
  const most = LOCALES.reduce((best, code) => (counts[code] > counts[best] ? code : best));
  return counts[most] ? most : null;
}

const PIECE = 180;

/** Cuts a paragraph where a speaker would pause. Some browsers fall silent in the middle of longer pieces. */
export function speechPieces(text: string, limit = PIECE): string[] {
  const pieces: string[] = [];
  let piece = '';
  const add = (part: string) => {
    if (piece && piece.length + part.length > limit) { pieces.push(piece.trim()); piece = ''; }
    piece += part;
  };
  for (const sentence of text.replace(/\s+/g, ' ').match(/[^.!?…]+[.!?…]*["'”’)]*\s*|[.!?…]+/g) ?? []) {
    if (sentence.length <= limit) { add(sentence); continue; }
    for (const part of sentence.match(/[^,;:–—]+[,;:–—]*\s*|[,;:–—]+/g) ?? []) {
      if (part.length <= limit) { add(part); continue; }
      for (const word of part.match(/\S+\s*/g) ?? []) add(word);
    }
  }
  if (piece.trim()) pieces.push(piece.trim());
  return pieces.filter((part) => /[\p{L}\p{N}]/u.test(part));
}

const tag = (voice: SpeechSynthesisVoice) => voice.lang.toLowerCase().replace('_', '-'); // Android writes si_LK

/** The best voice for a language: a Sri Lankan one first, then a natural-sounding one. */
export function pickVoice(voices: SpeechSynthesisVoice[], language: Locale): SpeechSynthesisVoice | null {
  const score = (voice: SpeechSynthesisVoice) =>
    (tag(voice).endsWith('-lk') ? 4 : 0) + (/natural|neural|enhanced|premium/i.test(voice.name) ? 2 : 0) + (voice.default ? 1 : 0);
  return voices.filter((voice) => tag(voice).split('-')[0] === language).sort((a, b) => score(b) - score(a))[0] ?? null;
}

/** Browsers load their voices in the background, so the first answer may be empty. */
export function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  const voices = speechSynthesis.getVoices();
  if (voices.length) return Promise.resolve(voices);
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      speechSynthesis.removeEventListener?.('voiceschanged', done);
      resolve(speechSynthesis.getVoices());
    };
    const timer = setTimeout(done, 1500);
    speechSynthesis.addEventListener?.('voiceschanged', done);
  });
}
