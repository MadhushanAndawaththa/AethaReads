'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type RefObject } from 'react';
import { api } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { useAuth } from './AuthProvider';
import { Dialog } from './Dialog';
import { Icon } from './Icon';
import { useI18n } from './I18nProvider';
import { QuoteDialog } from './QuoteDialog';
import { useToast } from './Toast';

const MAX = 300;
const CONTEXT = 60;

export interface Picked {
  text: string;
  /** The words around it in the same paragraph; null when it spans several. */
  around: { before: string; after: string } | null;
}

/** What is selected inside the chapter, if it is short enough to quote. */
export function readSelection(root: HTMLElement): Picked | null {
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0).cloneRange();
  const blockOf = (node: Node) => (node instanceof Element ? node : node.parentElement)?.closest('p, li, h1, h2, h3, h4, blockquote');
  const block = blockOf(range.startContainer);
  if (!block || !root.contains(block)) return null;
  // Three quick clicks select a paragraph up to the start of whatever comes next.
  if (range.endOffset === 0 && !block.contains(range.endContainer)) range.setEnd(block, block.childNodes.length);
  if (!root.contains(range.endContainer)) return null;
  const raw = range.toString();
  const text = raw.trim();
  if (!text || [...text].length > MAX) return null;

  if (!block.contains(range.endContainer) || text.includes('\n')) return { text: selection.toString().trim() || text, around: null };

  const before = document.createRange();
  before.setStart(block, 0);
  before.setEnd(range.startContainer, range.startOffset);
  const after = document.createRange();
  after.setStart(range.endContainer, range.endOffset);
  after.setEnd(block, block.childNodes.length);
  const lead = raw.slice(0, raw.length - raw.trimStart().length);
  const tail = raw.slice(raw.trimEnd().length);
  return {
    text,
    around: {
      before: [...before.toString() + lead].slice(-CONTEXT).join(''),
      after: [...tail + after.toString()].slice(0, CONTEXT).join(''),
    },
  };
}

interface Props {
  text: RefObject<HTMLElement | null>;
  chapterId: string;
  path: string;
  novelTitle: string;
  author: string;
  /** Corrections make sense only for the words the writer wrote, and not from the writer. */
  canCorrect: boolean;
}

/** Appears when a reader selects words: share them as a picture, or point out a mistake in them. */
export function SelectionBar({ text, chapterId, path, novelTitle, author, canCorrect }: Props) {
  const { t } = useI18n();
  const { whoIsHere } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [open, setOpen] = useState<{ kind: 'quote' | 'correct'; picked: Picked } | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    // Waits until the selection rests, and long enough for a press on the bar to land.
    const look = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setPicked(text.current && readSelection(text.current)), 300);
    };
    look(); // on a slow phone, words may be selected before this runs
    document.addEventListener('selectionchange', look);
    return () => { clearTimeout(timer); document.removeEventListener('selectionchange', look); };
  }, [text]);

  const start = async (kind: 'quote' | 'correct') => {
    if (!picked) return;
    if (kind === 'correct') {
      try {
        if (!(await whoIsHere())) return toast(t('signInFirst'), 'info', { label: t('signIn'), onClick: () => router.push(`/auth/login?next=${encodeURIComponent(pathname)}`) });
      } catch (err) {
        return toast(errorText(err, t), 'error');
      }
    }
    setOpen({ kind, picked });
    setPicked(null);
    window.getSelection()?.removeAllRanges();
  };

  const button = 'flex min-h-11 items-center gap-2 whitespace-nowrap rounded-md px-3 text-sm font-semibold hover:bg-[var(--bg-hover)]';
  return (
    <>
      {picked && !open && (
        <div className="pointer-events-none fixed inset-x-2 bottom-20 z-[46] flex justify-center md:bottom-8">
          <div className="card animate-slide-up pointer-events-auto flex flex-wrap justify-center p-1 shadow-2xl" onMouseDown={(event) => event.preventDefault()}>
            <button onClick={() => start('quote')} className={button}><Icon name="picture" className="h-4 w-4" /> {t('shareQuote')}</button>
            {canCorrect && picked.around && <button onClick={() => start('correct')} className={button}><Icon name="pen" className="h-4 w-4" /> {t('suggestCorrection')}</button>}
          </div>
        </div>
      )}
      {open?.kind === 'correct' && open.picked.around && (
        <CorrectionDialog chapterId={chapterId} original={open.picked.text} around={open.picked.around} onClose={() => setOpen(null)} />
      )}
      {open?.kind === 'quote' && <QuoteDialog quote={open.picked.text} title={novelTitle} author={author} path={path} text={text} onClose={() => setOpen(null)} />}
    </>
  );
}

function CorrectionDialog({ chapterId, original, around, onClose }: { chapterId: string; original: string; around: NonNullable<Picked['around']>; onClose: () => void }) {
  const { t } = useI18n();
  const { toast } = useToast();
  const [value, setValue] = useState(original);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.suggestCorrection(chapterId, { original, suggestion: value, text_before: around.before, text_after: around.after });
      toast(t('correctionSent'), 'success');
      onClose();
    } catch (err) {
      setError(errorText(err, t));
      setBusy(false);
    }
  };

  return (
    <Dialog title={t('suggestCorrection')} onClose={onClose}>
      <form onSubmit={send}>
        <p className="mb-3 text-sm text-[var(--text-secondary)]">{t('correctionHelp')}</p>
        <p className="mb-3 rounded-md bg-[var(--bg-secondary)] px-3 py-2 font-reading leading-relaxed text-[var(--text-muted)]">
          {[...around.before].length === CONTEXT && '…'}{around.before}<mark className="rounded bg-gold-500/30 px-0.5 text-[var(--text-primary)]">{original}</mark>{around.after}{[...around.after].length === CONTEXT && '…'}
        </p>
        <textarea data-autofocus value={value} onChange={(event) => setValue(event.target.value.replace(/\s*\n\s*/g, ' '))} rows={3} maxLength={MAX + CONTEXT} aria-label={t('correctionHelp')} className="field mb-3 resize-y font-reading !text-lg leading-relaxed" />
        {error && <p role="alert" className="mb-3 text-sm text-[var(--accent)]">{error}</p>}
        <button disabled={busy || value === original} className="btn-primary w-full py-3">{t(busy ? 'sending' : 'send')}</button>
      </form>
    </Dialog>
  );
}
