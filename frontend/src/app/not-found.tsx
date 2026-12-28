import Link from 'next/link';
import { getI18n } from '@/lib/i18n-server';

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <div className="mx-auto max-w-lg px-4 py-24 text-center">
      <h1 className="font-display text-3xl font-extrabold">{t('notFoundTitle')}</h1>
      <p className="mb-6 mt-2 text-[var(--text-secondary)]">{t('notFoundBody')}</p>
      <Link href="/browse" className="btn-primary">{t('findStory')}</Link>
    </div>
  );
}
