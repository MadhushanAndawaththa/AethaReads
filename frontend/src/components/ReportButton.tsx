'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useNeedAccount } from './AuthProvider';
import { Dialog } from './Dialog';
import { useI18n } from './I18nProvider';
import { ReasonList } from './Reasons';
import { useToast } from './Toast';

interface Props {
  targetType: 'comment' | 'review' | 'novel' | 'user' | 'chapter';
  targetId: string;
  className?: string;
}

export function ReportButton({ targetType, targetId, className = 'touch-compact py-2 text-sm text-[var(--text-muted)] hover:text-[var(--accent)]' }: Props) {
  const needAccount = useNeedAccount();
  const { t } = useI18n();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.createReport({ target_type: targetType, target_id: targetId, reason, details: details.trim() });
      toast(t('reportSent'), 'success');
      setOpen(false);
      setReason('');
      setDetails('');
    } catch (err) {
      toast(errorText(err, t), 'error');
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" onClick={async () => { if (await needAccount()) setOpen(true); }} className={className}>{t('report')}</button>
      {open && (
        <Dialog title={t('reportWhy')} onClose={() => setOpen(false)}>
          <form onSubmit={submit}>
            <ReasonList value={reason} onChange={setReason} label={t('reportWhy')} />
            <textarea value={details} onChange={(event) => setDetails(event.target.value)} rows={2} maxLength={1000} placeholder={t('reportDetails')} aria-label={t('reportDetails')} className="field mb-4 resize-y" />
            <button disabled={busy || !reason} className="btn-primary w-full py-3">{t(busy ? 'sending' : 'send')}</button>
          </form>
        </Dialog>
      )}
    </>
  );
}
