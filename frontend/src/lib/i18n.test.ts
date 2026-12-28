import { describe, expect, it } from 'vitest';
import { createTranslator, LOCALES, localeFromHeader, MESSAGES, storyDefault } from './i18n';

describe('messages', () => {
  it('has all three languages with the same placeholders', () => {
    for (const [key, texts] of Object.entries(MESSAGES)) {
      const names = texts.map((text) => (text.match(/\{\w+\}/g) ?? []).sort().join());
      expect(texts.every((text) => text.trim()), key).toBe(true);
      expect(new Set(names).size, key).toBe(1);
    }
  });
  it('gives every language its own text, with Tamil as the last to choose', () => {
    expect(LOCALES).toEqual(['si', 'en', 'ta']);
    expect(LOCALES.map((locale) => createTranslator(locale)('language'))).toEqual(['භාෂාව', 'Language', 'மொழி']);
  });
  it('fills placeholders', () => {
    expect(createTranslator('en')('chapterN', { n: 3 })).toBe('Chapter 3');
  });
  it('uses the singular for one', () => {
    const t = createTranslator('en');
    expect([t('chaptersN', { n: 1 }), t('challengeEntries', { n: 1 }), t('results', { n: 1 }), t('minutes', { n: 1 }), t('chaptersN', { n: 21 })])
      .toEqual(['1 chapter', '1 entry', '1 result', '1 min read', '21 chapters']);
    expect([t('views', { n: 1 }), t('views', { n: 2 }), t('status')]).toEqual(['view', 'views', 'Status']);
  });
  it('detects Sinhala and Tamil browsers', () => {
    expect(localeFromHeader('si-LK,si;q=0.9,en;q=0.8')).toBe('si');
    expect(localeFromHeader('ta')).toBe('ta');
    expect(localeFromHeader('fr-FR')).toBe('en');
    expect(localeFromHeader(null)).toBe('en');
  });
});

// The server has the same rule for the search, and the same cases (TestStoriesFirst).
describe('the stories that lists show first', () => {
  it.each([
    [{ browser: 'en-US,en;q=0.9' }, 'all'],
    [{ browser: null }, 'all'],
    [{ browser: 'si-LK' }, 'si'],
    [{ site: 'en', browser: 'si-LK' }, 'en'],
    [{ site: 'si', browser: 'en-US' }, 'si'],
    [{ site: 'si', stories: 'en', browser: null }, 'en'],
    [{ site: 'si', stories: 'all', browser: null }, 'all'],
    [{ site: 'fr', stories: 'fr', browser: null }, 'all'],
  ])('%o: %s', (known, stories) => {
    expect(storyDefault(known)).toBe(stories);
  });
});
