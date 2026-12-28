'use client';

import { Icon } from './Icon';
import { useI18n } from './I18nProvider';
import { useToast } from './Toast';
import { usePopover } from './usePopover';

interface Props {
  path: string;
  title: string;
  className?: string;
}

export function useCopyLink() {
  const { t } = useI18n();
  const { toast } = useToast();
  return async (path: string) => {
    const url = window.location.origin + path;
    try {
      await navigator.clipboard.writeText(url);
      toast(t('copied'), 'success');
    } catch {
      window.prompt(t('copyLink'), url);
    }
  };
}

/** The phone's own share sheet where there is one; WhatsApp, Facebook and copy elsewhere. */
export function ShareButton({ path, title, className = 'btn-secondary' }: Props) {
  const { t } = useI18n();
  const copyLink = useCopyLink();
  const { open, setOpen, ref } = usePopover<HTMLSpanElement>();

  const share = async () => {
    const url = window.location.origin + path;
    if (!navigator.share) return setOpen(!open);
    try {
      await navigator.share({ title, url });
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setOpen(true);
    }
  };

  const url = typeof window === 'undefined' ? '' : window.location.origin + path;
  const row = 'block w-full rounded px-3 py-2.5 text-left text-sm hover:bg-[var(--bg-hover)]';
  return (
    <span ref={ref} className="relative inline-flex">
      <button onClick={share} className={className} aria-expanded={open}><Icon name="share" className="h-4 w-4" /> {t('share')}</button>
      {open && (
        <span className="card absolute left-0 top-full z-30 mt-2 w-48 p-1 shadow-xl">
          <a className={row} target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${title}\n${url}`)}`}>WhatsApp</a>
          <a className={row} target="_blank" rel="noopener noreferrer" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`}>Facebook</a>
          <button className={row} onClick={() => copyLink(path).then(() => setOpen(false))}>{t('copyLink')}</button>
        </span>
      )}
    </span>
  );
}
