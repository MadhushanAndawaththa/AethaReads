'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import type { MessageKey } from '@/lib/i18n';
import { shouldAskForPush, turnPushOn } from '@/lib/push';
import { useAuth, useNeedAccount } from './AuthProvider';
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
  check: () => Promise<{ following: boolean }>;
  change: (on: boolean) => Promise<unknown>;
  label: MessageKey;
  /** Said after following, where it is not obvious what that does. */
  explain?: string;
  className?: string;
  /** Keeps the button out of the way unless there is something to undo. */
  onlyIfFollowing?: boolean;
}

function Follow({ check, change, label, explain, className = 'btn-secondary', onlyIfFollowing = false }: Props) {
  const { user } = useAuth();
  const { t } = useI18n();
  const { toast } = useToast();
  const needAccount = useNeedAccount();
  const askForNotices = useAskForNotices();
  const [following, setFollowing] = useState(false);
  const [known, setKnown] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;
    check().then((res) => { if (active) { setFollowing(res.following); setKnown(true); } }).catch(() => {});
    return () => { active = false; };
    // `check` is a new function on every render; the person is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  if (onlyIfFollowing && !(known && following)) return null;

  const press = async () => {
    const on = !following;
    setBusy(true);
    try {
      if (!(await needAccount())) return;
      await change(on);
      setFollowing(on);
      if (on && explain) toast(explain, 'success');
      if (on) askForNotices();
    } catch (err) {
      toast(errorText(err, t), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <button onClick={press} disabled={busy} aria-pressed={following} className={following ? 'btn-secondary !text-[var(--accent)]' : className}>
      <Icon name={following ? 'check' : 'bell'} className="h-4 w-4" /> {t(following ? 'following' : label)}
    </button>
  );
}

export function FollowButton({ slug, ...rest }: { slug: string; className?: string; onlyIfFollowing?: boolean }) {
  return <Follow {...rest} label="follow" check={() => api.checkFollowing(slug)} change={(on) => (on ? api.followNovel(slug) : api.unfollowNovel(slug))} />;
}

export function FollowWriterButton({ username, name, className }: { username: string; name: string; className?: string }) {
  const { user } = useAuth();
  const { t } = useI18n();
  if (user?.username === username) return null;
  return <Follow label="followWriter" className={className} explain={t('followedWriter', { name })} check={() => api.checkFollowingAuthor(username)} change={(on) => api.setFollowAuthor(username, on)} />;
}
