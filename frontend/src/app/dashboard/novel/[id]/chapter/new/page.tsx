'use client';

import { useParams } from 'next/navigation';
import { ChapterPage } from '@/components/ChapterPage';
import { useSavedDraft } from '@/components/NewWork';

export default function NewChapterPage() {
  const { id } = useParams<{ id: string }>();
  return useSavedDraft() ? null : <ChapterPage novelId={id} />;
}
