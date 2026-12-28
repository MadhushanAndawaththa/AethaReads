'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useAuth } from './AuthProvider';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';
import { useToast } from './Toast';

/** One tap to say thanks. It needs no account: most readers have none. */
export function HeartButton({ chapterId, count: initial }: { chapterId: string; count: number }) {
  const { t } = useI18n();
  const { loading } = useAuth();
  const { toast } = useToast();
  const [like, setLike] = useState({ liked: false, count: initial });
  const [busy, setBusy] = useState(false);
  const pressed = useRef(false);

  useEffect(() => {
    if (loading) return;
    // An answer that arrives after a press is out of date.
    api.getLike(chapterId).then((known) => { if (!pressed.current) setLike(known); }).catch(() => {});
  }, [chapterId, loading]);

  const press = async () => {
    const before = like;
    const liked = !like.liked;
    pressed.current = true;
    setBusy(true);
    setLike({ liked, count: Math.max(0, like.count + (liked ? 1 : -1)) });
    try {
      setLike(await api.setLike(chapterId, liked));
    } catch (err) {
      setLike(before);
      toast(errorText(err, t), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <button onClick={press} disabled={busy} aria-pressed={like.liked} className={`btn-secondary disabled:opacity-100 ${like.liked ? '!text-[var(--accent)]' : ''}`}>
      <Icon name="heart" filled={like.liked} className="h-5 w-5" /> <span>{t('like')}{like.count > 0 && <span className="ml-1.5 tabular-nums opacity-80">{like.count.toLocaleString('en')}</span>}</span>
    </button>
  );
}
