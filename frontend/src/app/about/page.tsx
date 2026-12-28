import type { Metadata } from 'next';
import Link from 'next/link';
import { ContactLink, ProsePage } from '@/components/ProsePage';
import { SITE_NAME } from '@/lib/utils';

export const metadata: Metadata = { title: 'About', alternates: { canonical: '/about' } };

export default function AboutPage() {
  return (
    <ProsePage title={`About ${SITE_NAME}`}>
      <p>{SITE_NAME} is a place to read and publish short web novels, short stories and poems in Sinhala, English and Tamil.</p>
      {SITE_NAME === 'Aetha' && <p>The name is Sinhala: ඇතා, the tusker. Ours carries an open book.</p>}
      <p>Plenty of Sri Lankans write. Far fewer get past the cost of printing a book, or past a Facebook post that is gone by the weekend. Here a story or a poem has a permanent address, and readers who are told when there is more.</p>
      <h2>What we care about</h2>
      <ul>
        <li>Short chapters that fit a bus ride or a tea break.</li>
        <li>Your own language first: choose it once, and the menus and the stories come in it.</li>
        <li>Low data use: text first, small covers, and chapters you can save for offline reading.</li>
        <li>Writers keep the rights to their work.</li>
      </ul>
      <h2>Take part</h2>
      <p><Link href="/browse">Read something</Link>, <Link href="/write">publish something of your own</Link>, or join a <Link href="/challenges">writing challenge</Link>. Schools, libraries and writing groups who want to run a challenge can write to <ContactLink />.</p>
    </ProsePage>
  );
}
