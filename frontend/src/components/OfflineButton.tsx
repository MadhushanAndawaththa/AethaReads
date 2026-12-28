'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { readLocalProgress } from '@/lib/localProgress';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';
import { useToast } from './Toast';

const AT_ONCE = 50;

/** Stores the chapters on the device for places without signal or data. A row of the "More" menu. */
export function OfflineButton({ slug, chapters }: { slug: string; chapters: number[] }) {
  const { t } = useI18n();
  const { toast } = useToast();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string[]>([]);

  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.ready.then(() => setReady(true));
  }, []);

  if (!ready || !chapters.length) return null;

  const save = async () => {
    setBusy(true);
    api.countUse('offline');
    // A long story is saved in parts, beginning with what this reader reads next.
    const place = readLocalProgress().find((item) => item.slug === slug)?.chapter ?? 1;
    const next = [...chapters.filter((n) => n >= place), ...chapters.filter((n) => n < place)]
      .map((n) => `/novel/${slug}/${n}`).filter((path) => !saved.includes(path)).slice(0, AT_ONCE);
    let arrived = 0;
    const { active } = await navigator.serviceWorker.ready;
    const channel = new MessageChannel();
    channel.port1.onmessage = ({ data }) => {
      if (data.path) {
        arrived += 1;
        setSaved((paths) => [...paths, data.path]);
      }
      if (data.done) {
        setBusy(false);
        if (!arrived) toast(t('noConnection'), 'error');
      }
    };
    active?.postMessage({ type: 'save', paths: next }, [channel.port2]);
  };

  const all = saved.length >= chapters.length;
  const label = all ? t('savedOffline') : saved.length ? t('savedOfflineSome', { n: saved.length, total: chapters.length }) : t(busy ? 'savingOffline' : 'saveOffline');
  return (
    <button onClick={save} disabled={busy || all} aria-busy={busy} aria-live="polite" className="flex w-full items-center gap-3 rounded px-3 py-2.5 text-left text-sm hover:bg-[var(--bg-hover)] disabled:opacity-60">
      <Icon name={all ? 'check' : 'download'} className="h-4 w-4" /> {label}
    </button>
  );
}
