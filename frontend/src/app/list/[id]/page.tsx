import type { Metadata } from 'next';
import Link from 'next/link';
import { Empty, NovelRow } from '@/components/novels';
import { ReportButton } from '@/components/ReportButton';
import { ShareButton } from '@/components/ShareButton';
import { getI18n } from '@/lib/i18n-server';
import { loadPublicList } from '@/lib/load';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { t } = await getI18n();
  const list = await loadPublicList((await params).id);
  return { title: list.name || t('readLater'), description: t('listBy', { name: list.owner_name || list.owner_username }), alternates: { canonical: `/list/${list.id}` } };
}

export default async function ListPage({ params }: Props) {
  const { t } = await getI18n();
  const list = await loadPublicList((await params).id);
  const [before, after] = t('listBy', { name: '|' }).split('|');
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="font-display text-3xl font-extrabold">{list.name || t('readLater')}</h1>
      <p className="mb-4 mt-1 text-[var(--text-muted)]">
        {before}<Link href={`/user/${list.owner_username}`} className="link">{list.owner_name || list.owner_username}</Link>{after}
      </p>
      <div className="mb-6 flex items-center gap-4"><ShareButton path={`/list/${list.id}`} title={list.name} /><ReportButton targetType="user" targetId={list.owner_id} /></div>
      {list.novels.length ? <div className="border-t border-[var(--border-color)]">{list.novels.map((novel) => <NovelRow key={novel.id} novel={novel} t={t} />)}</div> : <Empty title={t('emptyCatalogue')} />}
    </div>
  );
}
