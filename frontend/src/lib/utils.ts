import { LOCALE_NAMES, type Locale, type MessageKey, type Translate } from './i18n';
import type { ContentWarning, Genre, Novel, NovelLanguage, ReadingSettings } from './types';

export const SITE_NAME = process.env.NEXT_PUBLIC_SITE_NAME || 'Aetha';

/** Public address of the site. Read at run time, so only call it on the server. */
export function siteUrl(): string {
  return (process.env.SITE_URL || 'http://localhost:3001').replace(/\/$/, '');
}

export const DEFAULT_READING_SETTINGS: ReadingSettings = {
  fontSize: 19,
  lineHeight: 1.8,
  fontFamily: 'serif',
  maxWidth: 680,
};

export function formatNumber(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(n);
}

export function getLanguageLabel(language: NovelLanguage | '', t?: Translate): string {
  if (language === 'bilingual') return t ? t('bilingual') : 'Mixed';
  return language && LOCALE_NAMES[language];
}

export function statusKey(status: string): MessageKey {
  return status === 'completed' || status === 'hiatus' ? status : 'ongoing';
}

/** The whole work is one text, such as a poem. The server has the same rule (Novel.OnePart). */
export const isOnePart = ({ status, chapter_count: chapters }: Pick<Novel, 'status' | 'chapter_count'>) => status === 'completed' && chapters === 1;

/** Where a work opens. One text opens at once: a page about it would only stand in the way. */
export const storyPath = (novel: Pick<Novel, 'slug' | 'status' | 'chapter_count'>) => `/novel/${novel.slug}${isOnePart(novel) ? '/1' : ''}`;

/** "12 chapters", or what it is when there is only one text or none yet. */
export const extent = (novel: Novel, t: Translate) => (isOnePart(novel) || !novel.chapter_count ? t(`type_${novel.novel_type}`) : t('chaptersN', { n: novel.chapter_count }));

/** The beginning of a text, cut between two words. */
export const beginning = (text: string, letters: number) => (text.length <= letters ? text : text.slice(0, letters).replace(/\s+\S*$/, '') + '…');

const SIGNS: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&amp;': '&', '&#34;': '"', '&#39;': "'" };

/** The words of a stored text, as one line. The server writes some signs in the way of HTML, such as &#34;. */
export const plainText = (html: string) =>
  html.replace(/<\/?(?:em|strong)>/g, '').replace(/<[^>]*>/g, ' ').replace(/&(?:lt|gt|amp|#34|#39);/g, (sign) => SIGNS[sign]).replace(/\s+/g, ' ').trim();

const OPENING_LETTERS = 240;

/** What a list says about a work: the first lines of a poem, the description of a story. */
export function blurb({ opening, description }: Pick<Novel, 'opening' | 'description'>): string {
  if (!opening) return description;
  // The server cuts after so many letters, which may be in the middle of a word.
  return [...opening].length < OPENING_LETTERS ? opening : opening.replace(/\s+\S*$/, '') + '…';
}

/** "1st place" and so on; challenges have three winners. */
export function placeName(place: number, t: Translate): string {
  return t(place === 1 ? 'place1' : place === 2 ? 'place2' : 'place3');
}

export function genreName(genre: Genre, locale: Locale): string {
  return (locale === 'si' && genre.name_si) || (locale === 'ta' && genre.name_ta) || genre.name;
}

const WARNING_NAMES: Record<string, { si: string; ta: string }> = {
  'graphic-violence': { si: 'දරුණු ප්‍රචණ්ඩත්වය', ta: 'கொடூர வன்முறை' },
  'strong-language': { si: 'අසභ්‍ය වචන', ta: 'கடுமையான சொற்கள்' },
  'sexual-content': { si: 'ලිංගික අන්තර්ගතය', ta: 'பாலியல் உள்ளடக்கம்' },
  'self-harm': { si: 'සියදිවි හානි', ta: 'தற்காயம்' },
  abuse: { si: 'හිංසනය', ta: 'துன்புறுத்தல்' },
  'drug-use': { si: 'මත්ද්‍රව්‍ය භාවිතය', ta: 'போதைப்பொருள் பயன்பாடு' },
};

export function warningName(warning: ContentWarning, locale: Locale): string {
  return (locale !== 'en' && WARNING_NAMES[warning.slug]?.[locale]) || warning.name;
}

/** Reasons for a report, a take-down or a suspension. The server knows the same ones. */
export const REPORT_REASONS = ['copyright', 'spam', 'abuse', 'spoiler', 'adult', 'hate', 'other'] as const;

export function reasonText(reason: string, t: Translate): string {
  return (REPORT_REASONS as readonly string[]).includes(reason) ? t(`report_${reason}` as MessageKey) : reason;
}

/** What a moderator did to somebody's story or account, why, and how to object. */
export function moderated(what: 'takenDown' | 'accountSuspended', reason: string | undefined, t: Translate): string {
  return [t(what), reason && t('reasonWas', { reason: reasonText(reason, t) }), t('objection')].filter(Boolean).join(' ');
}

const SOCIAL_NAMES: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok' };
export const socialName = (key: string) => SOCIAL_NAMES[key] ?? key;

export const WORDS_PER_MINUTE = 200;

export function readingTime(words: number, t: Translate): string {
  const minutes = Math.max(1, Math.round(words / WORDS_PER_MINUTE));
  return minutes < 60 ? t('minutes', { n: minutes }) : t('hours', { n: Math.round(minutes / 60) });
}

/**
 * Where to go after signing in. Only places on this site: anything else would let a link
 * send people elsewhere. The browser's own parser decides, because a hidden tab or a
 * backslash also makes an address of another site.
 */
export function safeNext(next: string | null): string {
  const here = 'http://this.site.invalid';
  try {
    const { origin, pathname, search, hash } = new URL(next ?? '/', here);
    return origin === here && !pathname.startsWith('//') ? pathname + search + hash : '/';
  } catch {
    return '/';
  }
}

/** JSON for a <script> tag: "<" is escaped so a title can never close the tag. */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

/** A new id. Browsers have a function for it, but only the newer ones, and only over HTTPS. */
export function newId(): string {
  return crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (digit) =>
    (Number(digit) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(digit) / 4)))).toString(16));
}

/** Value for <input type="datetime-local">, which works in the visitor's own time zone. */
export function toLocalInput(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function getReadingSettingsFromStorage(): ReadingSettings {
  try {
    const stored = localStorage.getItem('aetha-reading-settings');
    if (stored) return { ...DEFAULT_READING_SETTINGS, ...JSON.parse(stored) };
  } catch {}
  return DEFAULT_READING_SETTINGS;
}

export function saveReadingSettings(settings: ReadingSettings): void {
  try {
    localStorage.setItem('aetha-reading-settings', JSON.stringify(settings));
  } catch {}
}
