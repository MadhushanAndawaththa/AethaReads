// Dates in words. Intl cannot do this for us: Chrome knows no Sinhala and answers in
// English, and newer servers say දුරුතු, the month of the poya calendar, for January.
// With the words written here every phone, computer and server shows the same.
import type { Locale } from './i18n';

const MONTHS: Record<Locale, string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  si: ['ජනවාරි', 'පෙබරවාරි', 'මාර්තු', 'අප්‍රේල්', 'මැයි', 'ජූනි', 'ජූලි', 'අගෝස්තු', 'සැප්තැම්බර්', 'ඔක්තෝබර්', 'නොවැම්බර්', 'දෙසැම්බර්'],
  ta: ['ஜனவரி', 'பெப்ரவரி', 'மார்ச்', 'ஏப்ரல்', 'மே', 'ஜூன்', 'ஜூலை', 'ஆகஸ்ட்', 'செப்டம்பர்', 'அக்டோபர்', 'நவம்பர்', 'டிசம்பர்'],
};

// Seconds in a step, then the words for one and for more of it.
const AGO: [number, Record<Locale, [string, string]>][] = [
  [60, { en: ['a minute ago', '{n} minutes ago'], si: ['මිනිත්තුවකට පෙර', 'මිනිත්තු {n}කට පෙර'], ta: ['1 நிமிடத்திற்கு முன்', '{n} நிமிடங்களுக்கு முன்'] }],
  [3600, { en: ['an hour ago', '{n} hours ago'], si: ['පැයකට පෙර', 'පැය {n}කට පෙර'], ta: ['1 மணிநேரத்திற்கு முன்', '{n} மணிநேரத்திற்கு முன்'] }],
  [86400, { en: ['a day ago', '{n} days ago'], si: ['දිනකට පෙර', 'දින {n}කට පෙර'], ta: ['1 நாளுக்கு முன்', '{n} நாட்களுக்கு முன்'] }],
  [604800, { en: ['a week ago', '{n} weeks ago'], si: ['සතියකට පෙර', 'සති {n}කට පෙර'], ta: ['1 வாரத்திற்கு முன்', '{n} வாரங்களுக்கு முன்'] }],
  [2629800, { en: ['a month ago', '{n} months ago'], si: ['මාසයකට පෙර', 'මාස {n}කට පෙර'], ta: ['1 மாதத்திற்கு முன்', '{n} மாதங்களுக்கு முன்'] }],
  [31557600, { en: ['a year ago', '{n} years ago'], si: ['වසරකට පෙර', 'වසර {n}කට පෙර'], ta: ['1 ஆண்டுக்கு முன்', '{n} ஆண்டுகளுக்கு முன்'] }],
];
const NOW: Record<Locale, string> = { en: 'just now', si: 'දැන්', ta: 'இப்போது' };

export function formatDate(date: string, locale: Locale = 'en', now = Date.now()): string {
  const seconds = Math.max(0, (now - Date.parse(date)) / 1000);
  const step = AGO.filter(([size]) => seconds >= size).pop();
  if (!step) return NOW[locale];
  const n = Math.floor(seconds / step[0]);
  const [one, more] = step[1][locale];
  return n === 1 ? one : more.replace('{n}', String(n));
}

const COLOMBO_MS = 5.5 * 3600_000; // no summer time, so this never changes

/** "24 December", in Sri Lankan time. */
export function formatShortDay(date: string, locale: Locale = 'en'): string {
  const day = new Date(Date.parse(date) + COLOMBO_MS);
  const month = MONTHS[locale][day.getUTCMonth()];
  return locale === 'si' ? `${month} ${day.getUTCDate()}` : `${day.getUTCDate()} ${month}`;
}

/** "24 December 2026", in Sri Lankan time. */
export function formatDay(date: string, locale: Locale = 'en'): string {
  const year = new Date(Date.parse(date) + COLOMBO_MS).getUTCFullYear();
  const day = formatShortDay(date, locale);
  return locale === 'si' ? `${year} ${day}` : `${day} ${year}`;
}

/** "December 2026", in Sri Lankan time. */
export function formatMonth(date: string, locale: Locale = 'en'): string {
  const day = new Date(Date.parse(date) + COLOMBO_MS);
  const month = MONTHS[locale][day.getUTCMonth()];
  return locale === 'si' ? `${day.getUTCFullYear()} ${month}` : `${month} ${day.getUTCFullYear()}`;
}

/** "18:30" on the clock of this device. */
export function formatTime(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** "24 December 18:30" by the calendar and clock of this device. */
export function formatDayTime(date: string, locale: Locale = 'en'): string {
  const at = new Date(date);
  const month = MONTHS[locale][at.getMonth()];
  return `${locale === 'si' ? `${month} ${at.getDate()}` : `${at.getDate()} ${month}`} ${formatTime(at)}`;
}
