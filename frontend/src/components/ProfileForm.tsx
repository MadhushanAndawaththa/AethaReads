'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { shrinkPicture } from '@/lib/picture';
import type { CurrentProfileResponse } from '@/lib/types';
import { socialName } from '@/lib/utils';
import { useAuth } from './AuthProvider';
import { Avatar } from './Avatar';
import { useI18n } from './I18nProvider';
import { useToast } from './Toast';

const SOCIALS = ['facebook', 'instagram', 'youtube', 'tiktok'] as const;

/** How others see somebody. Links are only asked from people who publish. */
export function ProfileForm({ user: me, author_profile: author }: CurrentProfileResponse) {
  const { t } = useI18n();
  const { user, refreshUser } = useAuth();
  const { toast } = useToast();
  const [form, setForm] = useState({ display_name: me.display_name, bio: me.bio, website_url: author?.website_url ?? '', support_url: author?.support_url ?? '' });
  const [socials, setSocials] = useState<Record<string, string>>(() => {
    try { return JSON.parse(author?.social_links || '{}'); } catch { return {}; }
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'' | 'saving' | 'uploading'>('');
  const fileRef = useRef<HTMLInputElement>(null);
  if (!user) return null;
  const writes = user.role !== 'reader';

  const run = async (kind: 'saving' | 'uploading', change: () => Promise<unknown>) => {
    setBusy(kind);
    setError('');
    try {
      await change();
      await refreshUser();
      toast(t('saved'), 'success');
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusy('');
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const { display_name, bio, ...links } = form;
    run('saving', () => api.updateMyProfile({ display_name, bio, ...(writes && { ...links, social_links: JSON.stringify(socials) }) }));
  };

  const link = (label: string, value: string, change: (value: string) => void) => (
    <label key={label} className="block">
      <span className="field-label">{label}</span>
      <input type="url" value={value} onChange={(event) => change(event.target.value)} placeholder="https://" className="field" />
    </label>
  );

  return (
    <form onSubmit={save} className="space-y-5">
      <div className="flex items-center gap-4">
        <Avatar name={user.display_name || user.username} src={user.avatar_url} className="h-20 w-20 text-3xl" />
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" aria-label={t('photo')} onChange={({ target }) => { const file = target.files?.[0]; if (file) run('uploading', async () => api.uploadAvatar(await shrinkPicture(file, 512, 512))); }} className="sr-only" tabIndex={-1} />
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy !== ''} onClick={() => fileRef.current?.click()} className="btn-secondary text-sm">{t(busy === 'uploading' ? 'uploading' : 'uploadCover')}</button>
          {user.avatar_url && <button type="button" disabled={busy !== ''} onClick={() => run('uploading', () => api.deleteAvatar())} className="btn-secondary text-sm">{t('remove')}</button>}
        </div>
      </div>
      <label className="block">
        <span className="field-label">{t('shownName')}</span>
        <input required maxLength={60} autoComplete="name" value={form.display_name} onChange={(event) => setForm({ ...form, display_name: event.target.value })} className="field" />
      </label>
      <label className="block">
        <span className="field-label">{t('aboutYou')}</span>
        <textarea rows={3} maxLength={1000} value={form.bio} onChange={(event) => setForm({ ...form, bio: event.target.value })} className="field resize-y" />
      </label>
      {writes && (
        <>
          <div>
            {link(t('supportLink'), form.support_url, (value) => setForm({ ...form, support_url: value }))}
            <p className="mt-1 text-sm text-[var(--text-muted)]">{t('supportHint')}</p>
          </div>
          <details>
            <summary className="cursor-pointer py-2 font-semibold">{t('socialPages')}</summary>
            <div className="mt-2 grid gap-4 sm:grid-cols-2">
              {link(t('website'), form.website_url, (value) => setForm({ ...form, website_url: value }))}
              {[...new Set([...SOCIALS, ...Object.keys(socials)])].map((name) => link(socialName(name), socials[name] ?? '', (value) => setSocials({ ...socials, [name]: value })))}
            </div>
          </details>
        </>
      )}
      {error && <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button disabled={busy !== ''} className="btn-primary">{t(busy === 'saving' ? 'saving' : 'saveChanges')}</button>
        <Link href={`/user/${user.username}`} className="btn-secondary">{t('viewProfile')}</Link>
      </div>
    </form>
  );
}
