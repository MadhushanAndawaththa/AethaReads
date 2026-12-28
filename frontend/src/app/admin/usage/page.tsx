'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { Usage } from '@/lib/types';
import { formatNumber } from '@/lib/utils';

// In the order an editor would ask about them. docs/FEATURES.md says what each is for.
const GROUPS: [string, [string, string][]][] = [
  ['The site', [['reads', 'Chapters read'], ['reading_days', 'Reading days of people with an account'], ['accounts', 'New accounts'], ['press', 'Press a button first, then join or sign in'], ['chapters', 'Chapters published'], ['web_novel', 'New novels'], ['short_story', 'New short stories'], ['poetry', 'New poems']]],
  ['For readers', [
    ['listen', 'Listen to a chapter'], ['phone_notices', 'Turn on notices on a device'], ['story_follows', 'Follow a story'], ['writer_follows', 'Follow a writer'],
    ['saves', 'Save a story'], ['own_lists', 'Make an own list'], ['offline', 'Save for offline'], ['translate', 'Translate a chapter'],
  ]],
  ['Between readers and writers', [
    ['hearts', 'Press the heart'], ['ratings', 'Rate a story'], ['comments', 'Comment'], ['corrections', 'Send a correction'], ['quote', 'Share a line or a poem as a picture'], ['challenge_entries', 'Enter a challenge'],
  ]],
  ['For writers', [['import', 'Open a Word or text file'], ['export', 'Download a story as Word']]],
  ['Languages people choose', [['language_si', 'Sinhala for the site'], ['language_en', 'English for the site'], ['language_ta', 'Tamil for the site'], ['story_language', 'A language for the stories']]],
];

export default function AdminUsagePage() {
  const [usage, setUsage] = useState<Record<string, Usage> | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.getUsage().then(({ data }) => setUsage(Object.fromEntries(data.map((row) => [row.feature, row])))).catch((err) => setError(err.message));
  }, []);

  if (error) return <p role="alert">{error}</p>;
  if (!usage) return <div className="h-96 animate-pulse rounded-lg bg-[var(--bg-secondary)]" />;
  return (
    <>
      <h1 className="font-display text-3xl font-extrabold">Usage</h1>
      <p className="mb-6 mt-1 max-w-prose text-[var(--text-secondary)]">
        The last 30 days. Every tool has to earn its place: one that hardly anybody uses for three months should go. The project file docs/FEATURES.md says why each one is here.
      </p>
      <table className="w-full max-w-xl text-sm">
        <thead><tr className="border-b border-[var(--border-color)] text-left text-[var(--text-muted)]"><th className="py-2 font-semibold">What people do</th><th className="text-right font-semibold">Times</th><th className="pl-4 text-right font-semibold">People</th></tr></thead>
        {GROUPS.map(([group, rows]) => (
          <tbody key={group}>
            <tr><th colSpan={3} className="pb-1 pt-6 text-left text-base">{group}</th></tr>
            {rows.map(([feature, label]) => {
              const { uses, people } = usage[feature] ?? { uses: 0, people: null };
              return (
                <tr key={feature} className="border-b border-[var(--border-color)]">
                  <td className="py-2">{label}</td>
                  <td className={`text-right tabular-nums ${uses ? '' : 'text-[var(--text-muted)]'}`}>{formatNumber(uses)}</td>
                  <td className="pl-4 text-right tabular-nums text-[var(--text-muted)]">{people === null ? '' : formatNumber(people)}</td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
      <p className="mt-4 max-w-prose text-sm text-[var(--text-muted)]">“People” is empty where the site counts only how often a tool is used, not by whom.</p>
    </>
  );
}
