import type { Metadata } from 'next';
import { OfflineChapters } from '@/components/OfflineChapters';

export const metadata: Metadata = { title: 'Offline', robots: { index: false } };

export default function OfflinePage() {
  return (
    <>
      {/* Without a connection nobody can choose a language. */}
      <style>{'.language-bar { display: none }'}</style>
      <OfflineChapters />
    </>
  );
}
