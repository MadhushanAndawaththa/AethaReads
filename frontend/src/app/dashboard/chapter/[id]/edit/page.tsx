'use client';

import { useParams } from 'next/navigation';
import { ChapterPage } from '@/components/ChapterPage';
import { LoadFailed } from '@/components/LoadFailed';
import { useLoad } from '@/components/useLoad';
import { api } from '@/lib/api';

export default function EditChapterPage() {
  const { id } = useParams<{ id: string }>();
  const { data: chapter, error, reload } = useLoad(id, () => api.getChapterForEdit(id));
  if (chapter) return <ChapterPage novelId={chapter.novel_id} chapter={chapter} />;
  return error ? <LoadFailed error={error} onRetry={reload} /> : <div className="h-96 animate-pulse rounded-lg bg-[var(--bg-secondary)]" />;
}
