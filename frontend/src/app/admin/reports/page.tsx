'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useI18n } from '@/components/I18nProvider';
import { LoadFailed } from '@/components/LoadFailed';
import { ReasonDialog, SUSPEND_NOTE, TAKE_DOWN_NOTE } from '@/components/Reasons';
import { useToast } from '@/components/Toast';
import { useLoad } from '@/components/useLoad';
import { api } from '@/lib/api';
import { formatDay } from '@/lib/dates';
import { errorText } from '@/lib/errors';
import type { Report } from '@/lib/types';
import { reasonText } from '@/lib/utils';

const STATUS: Record<string, string> = { pending: 'Waiting', resolved: 'Handled', dismissed: 'Nothing wrong' };
const KINDS: Record<string, string> = { novel: 'Story', chapter: 'Chapter', comment: 'Comment', review: 'Review', user: 'Person' };

export default function AdminReportsPage() {
  const { t } = useI18n();
  const { toast } = useToast();
  const [filter, setFilter] = useState('pending');
  const [deciding, setDeciding] = useState<Report | null>(null);
  const { data: reports, error, reload } = useLoad(filter, async () => (await api.getAdminReports(filter)).data ?? []);

  const decide = async (report: Report, action: string, status: string, reason?: string) => {
    setDeciding(null);
    try {
      await api.updateAdminReport(report.id, { action, status, reason });
      toast('Done', 'success');
      await reload();
    } catch (err) {
      toast(errorText(err, t), 'error');
    }
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-extrabold">Reports</h1>
        <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Which reports" className="field w-auto">
          {Object.entries(STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          <option value="all">All</option>
        </select>
      </div>

      {!reports ? (error ? <LoadFailed onRetry={reload} /> : <div className="h-96 animate-pulse rounded-lg bg-[var(--bg-secondary)]" />) : (
        <ul className="space-y-4">
          {reports.map((report) => (
            <li key={report.id} className="card space-y-3 p-5">
              <div>
                <p className="font-semibold">{KINDS[report.target_type] ?? report.target_type}: {reasonText(report.reason, t)}</p>
                <p className="text-sm text-[var(--text-muted)]">
                  Reported by {report.reporter_username ? `@${report.reporter_username}` : 'somebody whose account is deleted'} on {formatDay(report.created_at)}{report.status !== 'pending' && ` · ${STATUS[report.status] ?? report.status}`}
                </p>
              </div>
              {report.target_preview && <blockquote className="break-words border-l-2 border-[var(--border-color)] pl-3 text-sm">{report.target_preview}</blockquote>}
              {report.details && <p className="break-words text-sm text-[var(--text-secondary)]">{report.details}</p>}
              {report.target_link
                ? <Link href={report.target_link} target="_blank" className="link inline-block text-sm">Open what was reported</Link>
                : <p className="text-sm text-[var(--text-secondary)]">This has been deleted since it was reported.</p>}
              <div className="flex flex-wrap gap-2">
                {report.target_link && ['comment', 'review'].includes(report.target_type) && (
                  <button onClick={() => decide(report, 'hide', 'resolved')} className="btn-primary text-sm">Hide</button>
                )}
                {report.target_link && ['novel', 'user'].includes(report.target_type) && (
                  <button onClick={() => setDeciding(report)} className="btn-primary text-sm">{report.target_type === 'novel' ? 'Take down' : 'Suspend'}</button>
                )}
                <button onClick={() => decide(report, 'resolve', 'resolved')} className="btn-secondary text-sm">Handled another way</button>
                <button onClick={() => decide(report, 'dismiss', 'dismissed')} className="btn-secondary text-sm">Nothing wrong</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {deciding && (
        <ReasonDialog
          title={deciding.target_type === 'novel' ? `Take down “${deciding.target_preview}”?` : `Suspend ${deciding.target_preview}?`}
          note={deciding.target_type === 'novel' ? TAKE_DOWN_NOTE : SUSPEND_NOTE} button={deciding.target_type === 'novel' ? 'Take down' : 'Suspend'} reported={deciding.reason}
          onChoose={(reason) => decide(deciding, deciding.target_type === 'novel' ? 'hide' : 'suspend', 'resolved', reason)} onClose={() => setDeciding(null)}
        />
      )}
      {reports?.length === 0 && <p className="py-8 text-[var(--text-muted)]">{filter === 'pending' ? 'No reports are waiting.' : 'No reports found.'}</p>}
    </>
  );
}
