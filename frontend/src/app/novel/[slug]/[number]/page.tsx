import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AdultGate } from '@/components/AdultGate';
import { ChapterReader } from '@/components/ChapterReader';
import { adultAllowed } from '@/lib/adult-server';
import { loadChapter } from '@/lib/load';
import { beginning, jsonLd, plainText, siteUrl } from '@/lib/utils';

type Props = { params: Promise<{ slug: string; number: string }> };

async function load(params: Props['params']) {
  const { slug, number } = await params;
  if (!/^[1-9]\d{0,5}$/.test(number)) notFound();
  return { slug, data: await loadChapter(slug, Number(number)) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, data } = await load(params);
  const { chapter } = data;
  const title = data.one_part ? `${data.novel_title} – ${data.author}` : `${chapter.title} – ${data.novel_title}`;
  if (data.adult) return { title, robots: { index: false } };
  const description = beginning(plainText(chapter.content), 180);
  const picture = (data.one_part && data.novel_cover_url) || '/og.png';
  return { title, description, alternates: { canonical: `/novel/${slug}/${chapter.chapter_number}` }, openGraph: { type: 'article', title, description, images: [picture] } };
}

export default async function ChapterPage({ params }: Props) {
  const { slug, data } = await load(params);
  if (data.adult && !(await adultAllowed())) return <AdultGate title={data.novel_title} />;
  const { chapter } = data;
  const story = `${siteUrl()}/novel/${slug}`;
  const url = `${story}/${chapter.chapter_number}`;
  const poem = data.novel_type === 'poetry';
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(data.one_part ? {
        '@context': 'https://schema.org', '@type': poem ? 'CreativeWork' : 'ShortStory', name: data.novel_title, url, wordCount: chapter.word_count,
        author: { '@type': 'Person', name: data.author }, genre: poem ? 'Poetry' : undefined, inLanguage: data.novel_language === 'bilingual' ? undefined : data.novel_language,
      } : {
        '@context': 'https://schema.org', '@type': 'Chapter', name: chapter.title, position: chapter.chapter_number, url,
        wordCount: chapter.word_count, isPartOf: { '@type': 'Book', name: data.novel_title, url: story },
      }) }} />
      <ChapterReader key={chapter.id} data={data} />
    </>
  );
}
