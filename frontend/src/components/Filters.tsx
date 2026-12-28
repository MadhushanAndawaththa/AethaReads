'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { browseUrl, POEM_SORTS, SORTS, type FilterValues } from '@/lib/browse';
import type { Genre } from '@/lib/types';
import { genreName } from '@/lib/utils';
import { AdultSwitch } from './AdultGate';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';

export function Filters({ values, genres, adult }: { values: FilterValues; genres: Genre[]; adult: boolean }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // A choice counts at once. Until the page for it has arrived, a second one must not undo the first.
  const page = browseUrl(values);
  const [latest, setLatest] = useState({ page, values });
  const chosen = latest.page === page ? latest.values : values;
  const set = (key: keyof FilterValues, value: string) => {
    const next = { ...chosen, [key]: value };
    setLatest({ page, values: next });
    router.push(browseUrl(next), { scroll: false });
  };
  // The language and the kind of work stand above the list, and choices that say nothing about a poem stay away.
  const active = Object.entries(chosen).filter(([key, value]) => value && !['sort', 'type', 'language'].includes(key)).length;
  const poems = chosen.type === 'poetry';

  // On a phone two stand next to each other, except where the names are long.
  const select = (key: keyof FilterValues, label: string, options: [string, string][], { any = true, wide = false } = {}) => (
    <label className={wide ? 'col-span-2 lg:col-span-1' : ''}>
      <span className="field-label">{label}</span>
      <select value={chosen[key] ?? (any ? '' : options[0][0])} onChange={(event) => set(key, event.target.value)} className="field">
        {any && <option value="">{t('any')}</option>}
        {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </label>
  );

  return (
    <div>
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="btn-secondary w-full lg:hidden">
        <Icon name="list" className="h-4 w-4" /> {t('filters')}{active > 0 && ` (${active})`}
      </button>
      <div className={`${open ? 'mt-4 grid' : 'hidden'} grid-cols-2 gap-4 lg:grid lg:grid-cols-1`}>
        {select('sort', t('sort'), (poems ? POEM_SORTS : SORTS).map(([value, key]) => [value, t(key)]), { any: false, wide: true })}
        {!poems && <>
          {select('length', t('length'), [['short', t('lengthShort')], ['medium', t('lengthMedium')], ['long', t('lengthLong')]])}
          {select('status', t('status'), [['ongoing', t('ongoing')], ['completed', t('completed')], ['hiatus', t('hiatus')]])}
          {select('genre', t('genre'), genres.map((genre) => [genre.slug, genreName(genre, locale)]), { wide: true })}
        </>}
        <AdultSwitch on={adult} className="col-span-2 lg:col-span-1" />
        {active > 0 && <button onClick={() => router.push(browseUrl({ type: chosen.type, language: chosen.language }))} className="link col-span-2 text-left text-sm lg:col-span-1">{t('clear')}</button>}
      </div>
    </div>
  );
}
