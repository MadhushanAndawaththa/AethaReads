'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { readLocalProgress } from '@/lib/localProgress';
import { SITE_NAME } from '@/lib/utils';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';
import { useToast } from './Toast';

const AT_ONCE = 50;

/** Stores the chapters on the device for places without signal or data. A row of the "More" menu. */
export function OfflineButton({ slug, chapters }: { slug: string; chapters: number[] }) {
  const { t } = useI18n();
  const { toast } = useToast();
  const [stored, setStored] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  // What is here already, also from an earlier visit.
  const look = useCallback(async () => {
    const pages = await (await caches.open('aetha-chapters-v1')).keys();
    setStored(pages.map((request) => new URL(request.url).pathname));
  }, []);
  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.ready.then(look).catch(() => {});
  }, [look]);

  if (!stored || !chapters.length) return null;
  const pathOf = (n: number) => `/novel/${slug}/${n}`;
  const total = chapters.length;
  const saved = chapters.filter((n) => stored.includes(pathOf(n))).length;

  const save = async () => {
    setBusy(true);
    api.countUse('offline');
    // A long story is saved in parts, beginning with what this reader reads next.
    const place = readLocalProgress().find((item) => item.slug === slug)?.chapter ?? 1;
    const paths = [...chapters.filter((n) => n >= place), ...chapters.filter((n) => n < place)]
      .map(pathOf).filter((path) => !stored.includes(path)).slice(0, AT_ONCE);
    let arrived = 0;
    const { active } = await navigator.serviceWorker.ready;
    const channel = new MessageChannel();
    channel.port1.onmessage = ({ data }) => {
      if (data.path) {
        arrived += 1;
        setStored((known) => [...(known ?? []), data.path]);
      }
      if (data.done) {
        setBusy(false);
        look().catch(() => {});
        if (arrived) toast(t('offlineWhere', { site: SITE_NAME }), 'success');
        else toast(t('noConnection'), 'error');
      }
    };
    active?.postMessage({ type: 'save', paths }, [channel.port2]);
  };

  const all = saved >= total;
  const label = all ? t('savedOffline') : busy ? `${t('savingOffline')} ${saved} / ${total}` : saved ? t('saveOfflineRest', { n: saved, total }) : t('saveOffline');
  return (
    <button onClick={save} disabled={busy || all} aria-busy={busy} aria-live="polite" className="flex w-full items-center gap-3 rounded px-3 py-2.5 text-left text-sm hover:bg-[var(--bg-hover)] disabled:opacity-60">
      <Icon name={all ? 'check' : 'download'} className="h-4 w-4" /> {label}
    </button>
  );
}
