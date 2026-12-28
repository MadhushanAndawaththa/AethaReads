'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { LOCALE_COOKIE, LOCALE_NAMES, LOCALES, storyDefault, STORIES_COOKIE, type Locale, type StoryLanguage } from '@/lib/i18n';
import { useI18n } from './I18nProvider';
import { useToast } from './Toast';

const STORY_LANGUAGES = ['all', ...LOCALES] as const;

/** Gives the site its language from now on. */
export function useSiteLanguage() {
  const { t } = useI18n();
  const { toast } = useToast();
  return async (language: Locale) => {
    try {
      await api.chooseLanguage({ language });
      // A full reload swaps the text of every server-rendered part at once.
      window.location.reload();
    } catch (err) {
      toast(errorText(err, t), 'error');
    }
  };
}

/** Asks once, above the first page that somebody opens. */
export function LanguageBar() {
  const { t, chosen } = useI18n();
  const choose = useSiteLanguage();
  if (chosen) return null;
  return (
    <section aria-label={t('chooseLanguage')} className="language-bar flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] px-3 py-1.5">
      <span aria-hidden="true" className="text-sm">{t('chooseLanguage')}</span>
      <LanguageButtons codes={LOCALES} onChoose={choose} />
    </section>
  );
}

/** Stands above a list of stories. Every list starts with what was picked here the last time. */
export function StoryLanguages({ on, path }: { on: StoryLanguage; path: string }) {
  const { t, chosen } = useI18n();
  const linked = useSearchParams().has('language');
  // On a first visit the bar at the top asks already, and the same names twice would confuse.
  if (!chosen && !linked && on === 'all') return null;
  return (
    <nav aria-label={t('storiesLanguage')} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
      {STORY_LANGUAGES.map((code) => (
        <Link
          key={code}
          href={`${path}${path.includes('?') ? '&' : '?'}language=${code}`}
          prefetch={false}
          // This list shows what was asked for, even if it cannot be remembered.
          onClick={() => { api.chooseLanguage({ stories: code }).catch(() => {}); }}
          aria-current={code === on ? 'true' : undefined}
          className={`chip whitespace-nowrap ${code === on ? 'chip-on' : ''}`}
        >
          <Name code={code} />
        </Link>
      ))}
    </nav>
  );
}

/** The language that lists of stories start with, once it is known, and a way to change it. */
export function useStoryLanguage() {
  const { t } = useI18n();
  const { toast } = useToast();
  const [stories, setStories] = useState<StoryLanguage>();
  useEffect(() => {
    const cookie = (name: string) => document.cookie.split('; ').find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
    setStories(storyDefault({ stories: cookie(STORIES_COOKIE), site: cookie(LOCALE_COOKIE), browser: navigator.language }));
  }, []);

  const choose = async (next: StoryLanguage) => {
    setStories(next);
    try {
      await api.chooseLanguage({ stories: next });
    } catch (err) {
      setStories(stories);
      toast(errorText(err, t), 'error');
    }
  };
  return [stories, choose] as const;
}

/** Both choices, for the settings. */
export function LanguageSettings({ stories, chooseStories }: { stories?: StoryLanguage; chooseStories: (code: StoryLanguage) => void }) {
  const { t, locale } = useI18n();
  const chooseSite = useSiteLanguage();
  return (
    <>
      <p className="text-sm text-[var(--text-muted)]">{t('languageHint')}</p>
      <div role="group" aria-label={t('siteLanguage')} className="mt-4">
        <p className="field-label">{t('siteLanguage')}</p>
        <LanguageButtons codes={LOCALES} on={locale} onChoose={chooseSite} />
      </div>
      <div role="group" aria-label={t('storiesLanguage')} className="mt-4">
        <p className="field-label">{t('storiesLanguage')}</p>
        <LanguageButtons codes={STORY_LANGUAGES} on={stories} onChoose={chooseStories} />
      </div>
    </>
  );
}

function LanguageButtons<Code extends StoryLanguage>({ codes, on, onChoose }: { codes: readonly Code[]; on?: Code; onChoose: (code: Code) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {codes.map((code) => (
        <button key={code} type="button" aria-pressed={on && code === on} onClick={() => onChoose(code)} className={`chip ${code === on ? 'chip-on' : 'bg-[var(--bg-primary)]'}`}>
          <Name code={code} />
        </button>
      ))}
    </div>
  );
}

/** Every language calls itself by its own name. */
function Name({ code }: { code: StoryLanguage }) {
  const { t } = useI18n();
  return code === 'all' ? t('allLanguages') : <span lang={code} className="language-name">{LOCALE_NAMES[code]}</span>;
}
