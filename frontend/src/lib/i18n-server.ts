import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { createTranslator, isLocale, isStoryLanguage, localeFromHeader, LOCALE_COOKIE, storyDefault, STORIES_COOKIE, type StoryLanguage } from './i18n';

export const getI18n = cache(async () => {
  const saved = (await cookies()).get(LOCALE_COOKIE)?.value;
  const chosen = isLocale(saved);
  const locale = chosen ? saved : localeFromHeader((await headers()).get('accept-language'));
  return { locale, chosen, t: createTranslator(locale) };
});

/** The language of the stories in a list: the one in its address, else what this reader prefers. */
export async function storyLanguage(asked: unknown): Promise<StoryLanguage> {
  if (isStoryLanguage(asked)) return asked;
  const jar = await cookies();
  return storyDefault({ stories: jar.get(STORIES_COOKIE)?.value, site: jar.get(LOCALE_COOKIE)?.value, browser: (await headers()).get('accept-language') });
}
