'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { api } from '@/lib/api';
import { drawQuote, QUOTE_HEIGHT, QUOTE_WIDTH } from '@/lib/quote';
import { Dialog } from './Dialog';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';
import { useCopyLink } from './ShareButton';
import { useToast } from './Toast';

interface Props {
  quote: string;
  title: string;
  author: string;
  path: string;
  /** The text on the page, whose font the picture takes over. */
  text: RefObject<HTMLElement | null>;
  onClose: () => void;
}

/** Shows a line or a whole poem as a picture, ready to be sent or kept. */
export function QuoteDialog({ quote, title, author, path, text, onClose }: Props) {
  const { t } = useI18n();
  const { toast } = useToast();
  const copyLink = useCopyLink();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [picture, setPicture] = useState<File | null>(null);
  const [canShare, setCanShare] = useState(false);

  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    let active = true;
    const family = (element: Element | null | undefined) => (element ? getComputedStyle(element).fontFamily : 'serif');
    drawQuote(target, { text: quote, title, author, textFont: family(text.current), titleFont: family(document.querySelector('.font-display')) })
      .then(() => target.toBlob((blob) => {
        if (!blob || !active) return;
        const file = new File([blob], 'aetha-quote.png', { type: 'image/png' });
        setPicture(file);
        setCanShare(!!navigator.canShare?.({ files: [file] }));
      }, 'image/png'));
    return () => { active = false; };
  }, [quote, title, author, text]);

  const finish = () => { api.countUse('quote'); onClose(); };

  const share = async () => {
    if (!picture) return;
    try {
      await navigator.share({ files: [picture], text: window.location.origin + path });
      finish();
    } catch (err) {
      if ((err as Error).name !== 'AbortError') toast(t('errorTitle'), 'error');
    }
  };

  const download = () => {
    if (!picture) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(picture);
    link.download = picture.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    finish();
  };

  return (
    <Dialog title={t('shareQuote')} onClose={onClose}>
      <canvas ref={canvas} width={QUOTE_WIDTH} height={QUOTE_HEIGHT} role="img" aria-label={quote} className="mx-auto mb-4 block max-h-[55dvh] max-w-full rounded-md" />
      <div className="flex gap-2">
        {canShare && <button onClick={share} className="btn-primary flex-1 py-3"><Icon name="share" className="h-4 w-4" /> {t('share')}</button>}
        <button onClick={download} disabled={!picture} className={`${canShare ? 'btn-secondary' : 'btn-primary'} flex-1 py-3`}><Icon name="download" className="h-4 w-4" /> {t('download')}</button>
      </div>
      <button onClick={() => copyLink(path).then(onClose)} className="link mx-auto mt-2 block px-3 py-2 text-sm">{t('copyLink')}</button>
    </Dialog>
  );
}
