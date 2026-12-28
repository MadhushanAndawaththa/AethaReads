'use client';

import { useParams, useRouter } from 'next/navigation';
import { ChapterPage } from '@/components/ChapterPage';

export default function NewChapterPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  return <ChapterPage novelId={id} onCreated={() => router.push(`/dashboard/novel/${id}`)} />;
}
