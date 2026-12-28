'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import type { MessageKey } from '@/lib/i18n';
import { shouldAskForPush, turnPushOn } from '@/lib/push';
import { useAccountPress } from './AccountPress';
import { useAuth } from './AuthProvider';
import { useConfirm } from './ConfirmDialog';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';
import { useToast } from './Toast';

/** After the first follow, asks once whether this device should get notices too. */
function useAskForNotices() {
  const { t, locale } = useI18n();
  const { confirm } = useConfirm();
  const { toast } = useToast();
  return async () => {
    if (!(await shouldAskForPush())) return;
    if (!(await confirm({ message: t('phoneNoticeAsk'), confirmLabel: t('phoneNoticeYes'), cancelLabel: t('phoneNoticeNo') }))) return;
    const state = await turnPushOn(locale).catch(() => 'off');
    toast(t(state === 'on' ? 'phoneNoticesOn' : state === 'blocked' ? 'phoneNoticesBlocked' : 'errorTitle'), state === 'on' ? 'success' : 'info');
  };
}

interface Props {
  /** What is followed. */
  id: string;
  check: () => Promise<{ following: boolean }>;
  change: (on: boolean) => Promise<unknown>;
  label: MessageKey;
  /** Said after following, because the word alone does not tell what it does. */
  explain: string;
  className?: string;
  /** Where on the page the button is, if not at the top. */
  hash?: string;
  /** Keeps the button out of the way unless there is something to undo. */
  onlyIfFollowing?: boolean;
}

function Follow({ id, check, change, label, explain, className = 'btn-secondary', hash, onlyIfFollowing = false }: Props) {
  const { user } = useAuth();
  const { t } = useI18n();
  const { toast } = useToast();
  const askForNotices = useAskForNotices();
  const [following, setFollowing] = useState(false);
  const [known, setKnown] = useState(false);
  const [busy, setBusy] = useState(false);
  const pressed = useRef(false);

  useEffect(() => {
    if (!user) return;
    let active = true;
    // An answer that arrives after a press is out of date.
    check().then((res) => { if (active && !pressed.current) { setFollowing(res.following); setKnown(true); } }).catch(() => {});
    return () => { active = false; };
    // `check` is a new function on every render; the person is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const press = useAccountPress(id, t(label), async (on: boolean) => {
    pressed.current = true;
    setBusy(true);
    try {
      await change(on);
      setFollowing(on);
      setKnown(true);
      if (!on) return;
      toast(explain, 'success');
      askForNotices();
    } catch (err) {
      toast(errorText(err, t), 'error');
    } finally {
      setBusy(false);
    }
  }, { hash });

  if (onlyIfFollowing && !(known && following)) return null;
  return (
    <button onClick={() => press(!following)} disabled={busy} aria-pressed={following} className={following ? 'btn-secondary !text-[var(--accent)]' : className}>
      <Icon name={following ? 'check' : 'bell'} className="h-4 w-4" /> {t(following ? 'following' : label)}
    </button>
  );
}

export function FollowButton({ slug, ...rest }: { slug: string; className?: string; hash?: string; onlyIfFollowing?: boolean }) {
  const { t } = useI18n();
  return <Follow {...rest} id={`follow:${slug}`} label="follow" explain={t('followedStory')} check={() => api.checkFollowing(slug)} change={(on) => (on ? api.followNovel(slug) : api.unfollowNovel(slug))} />;
}

export function FollowWriterButton({ username, name, ...rest }: { username: string; name: string; className?: string; hash?: string }) {
  const { user } = useAuth();
  const { t } = useI18n();
  if (user?.username === username) return null;
  return <Follow {...rest} id={`writer:${username}`} label="followWriter" explain={t('followedWriter', { name })} check={() => api.checkFollowingAuthor(username)} change={(on) => api.setFollowAuthor(username, on)} />;
}
