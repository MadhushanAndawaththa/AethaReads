'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { Challenge } from '@/lib/types';
import { Dialog } from './Dialog';
import { LoadFailed } from './LoadFailed';
import { useLoad } from './useLoad';

const PLACES = ['1st place', '2nd place', '3rd place'];

/** For admins: gives the first three places of a challenge that has ended. */
export function WinnersPicker({ challenge, onSave, onClose }: { challenge: Challenge; onSave: (novelIds: string[]) => void; onClose: () => void }) {
  const { data: entries, error, reload } = useLoad(challenge.slug, async () => (await api.getChallenge(challenge.slug)).entries);
  const [chosen, setChosen] = useState(['', '', '']);
  useEffect(() => {
    if (entries) setChosen(PLACES.map((_, i) => entries.find((entry) => entry.place === i + 1)?.id ?? ''));
  }, [entries]);

  return (
    <Dialog title={`Winners of “${challenge.title}”`} onClose={onClose}>
      {/* Without the entries, "Save" would take the prizes away again. */}
      {!entries && !!error && <LoadFailed onRetry={reload} />}
      {entries && (
        <form onSubmit={(event) => { event.preventDefault(); onSave(chosen); }} className="space-y-4">
          {PLACES.map((label, i) => (
            <label key={label} className="block">
              <span className="field-label">{label}</span>
              <select value={chosen[i]} onChange={(event) => setChosen(chosen.map((id, at) => (at === i ? event.target.value : id)))} className="field">
                <option value="">Nobody</option>
                {entries.filter((entry) => entry.id === chosen[i] || !chosen.includes(entry.id)).map((entry) => <option key={entry.id} value={entry.id}>{entry.title} – {entry.author}</option>)}
              </select>
            </label>
          ))}
          <p className="text-sm text-[var(--text-muted)]">The writers get a notice, and the place is shown on their story.</p>
          <button className="btn-primary w-full py-3">Save winners</button>
        </form>
      )}
    </Dialog>
  );
}
