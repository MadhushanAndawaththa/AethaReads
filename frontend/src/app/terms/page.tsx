import type { Metadata } from 'next';
import Link from 'next/link';
import { ContactLink, ProsePage } from '@/components/ProsePage';
import { SITE_NAME } from '@/lib/utils';

export const metadata: Metadata = { title: 'Terms', alternates: { canonical: '/terms' } };

export default function TermsPage() {
  return (
    <ProsePage title="Terms of use" updated="December 2026">
      <p>These terms apply when you use {SITE_NAME}. If you do not agree with them, please do not use the site.</p>
      <h2>Your account</h2>
      <p>Give a working email address, keep your password to yourself, and tell us if someone else gets into your account. You are responsible for what is posted from it. You can delete it yourself at any time, in the settings. If you are under 18, use the site with the consent of a parent or guardian.</p>
      <h2>What you publish</h2>
      <p>You keep all rights to what you publish. You give us a free, non-exclusive permission to store it, show it to readers, and promote it with its title, cover and a short excerpt. That permission ends when you delete the work, apart from copies that remain for a short time in backups.</p>
      <p>By publishing you confirm that the work is yours or that you have permission to publish it, and that it follows the <Link href="/guidelines">guidelines</Link>.</p>
      <h2>What we may do</h2>
      <p>We may hide content or suspend accounts that break these terms, the guidelines or the law. We may change or stop parts of the service. If a change affects your published work, we will give you reasonable time to copy it.</p>
      <h2>What we do not promise</h2>
      <p>The site is provided as it is. We work to keep it running and safe, but cannot promise that it is always available or free of mistakes. Keep your own copy of everything you write. Stories express the views of their authors, not ours.</p>
      <h2>Law and contact</h2>
      <p>These terms follow the laws of Sri Lanka. Questions: <ContactLink />.</p>
    </ProsePage>
  );
}
