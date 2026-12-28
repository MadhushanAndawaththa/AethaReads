'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useAdminList } from '@/components/AdminSearch';
import { useConfirm } from '@/components/ConfirmDialog';
import { WinnersPicker } from '@/components/WinnersPicker';
import { api } from '@/lib/api';
import { formatDay } from '@/lib/dates';
import { LOCALE_NAMES, LOCALES } from '@/lib/i18n';
import type { Challenge } from '@/lib/types';

const EMPTY = { title: '', description: '', language: '', min_words: 300, starts_at: '', ends_at: '' };

export default function AdminChallengesPage() {
  const { rows, act } = useAdminList(api.getChallenges);
  const { confirm } = useConfirm();
  const [form, setForm] = useState(EMPTY);
  const [judging, setJudging] = useState<Challenge | null>(null);
  const set = (key: keyof typeof EMPTY) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm({ ...form, [key]: key === 'min_words' ? Number(event.target.value) : event.target.value });

  const create = (event: React.FormEvent) => {
    event.preventDefault();
    act(async () => {
      await api.createChallenge({ ...form, starts_at: new Date(form.starts_at).toISOString(), ends_at: new Date(form.ends_at).toISOString() });
      setForm(EMPTY);
    }, 'Challenge created');
  };

  return (
    <>
      <h1 className="mb-4 font-display text-3xl font-extrabold">Challenges</h1>
      <ul className="mb-10 border-t border-[var(--border-color)]">
        {rows?.map((challenge) => (
          <li key={challenge.id} className="flex items-center gap-3 border-b border-[var(--border-color)] py-3">
            <div className="min-w-0 flex-1">
              <Link href={`/challenges/${challenge.slug}`} className="font-semibold hover:text-[var(--accent)]">{challenge.title}</Link>
              <p className="text-sm text-[var(--text-muted)]">{formatDay(challenge.starts_at)} to {formatDay(challenge.ends_at)} · {challenge.entry_count} entries</p>
            </div>
            {challenge.entry_count > 0 && Date.parse(challenge.ends_at) < Date.now() && <button onClick={() => setJudging(challenge)} className="btn-secondary px-3 py-1.5 text-sm">Winners</button>}
            <button onClick={async () => {
              if (await confirm({ message: `Delete “${challenge.title}” and its list of entries? The stories themselves stay.`, confirmLabel: 'Delete', danger: true })) act(() => api.deleteChallenge(challenge.id), 'Challenge deleted');
            }} className="btn-secondary px-3 py-1.5 text-sm">Delete</button>
          </li>
        ))}
        {rows?.length === 0 && <li className="py-6 text-[var(--text-muted)]">No challenges yet.</li>}
      </ul>

      {judging && (
        <WinnersPicker challenge={judging} onClose={() => setJudging(null)} onSave={(ids) => {
          act(() => api.setChallengeWinners(judging.id, ids), 'Winners saved');
          setJudging(null);
        }} />
      )}

      <h2 className="section-title mb-4">New challenge</h2>
      <form onSubmit={create} className="max-w-xl space-y-4">
        <label className="block"><span className="field-label">Title</span><input required maxLength={150} value={form.title} onChange={set('title')} className="field" /></label>
        <label className="block"><span className="field-label">Rules and theme</span><textarea required rows={5} value={form.description} onChange={set('description')} className="field resize-y" /></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label><span className="field-label">Starts</span><input type="datetime-local" required value={form.starts_at} onChange={set('starts_at')} className="field" /></label>
          <label><span className="field-label">Ends</span><input type="datetime-local" required value={form.ends_at} onChange={set('ends_at')} className="field" /></label>
          <label><span className="field-label">Language</span>
            <select value={form.language} onChange={set('language')} className="field"><option value="">Any</option>{LOCALES.map((code) => <option key={code} value={code}>{LOCALE_NAMES[code]}</option>)}</select>
          </label>
          <label><span className="field-label">Minimum words</span><input type="number" min={0} value={form.min_words} onChange={set('min_words')} className="field" /></label>
        </div>
        <button className="btn-primary px-6 py-3">Create challenge</button>
      </form>
    </>
  );
}
