import type { Metadata } from 'next';
import { ContactLink, ProsePage } from '@/components/ProsePage';
import { SITE_NAME } from '@/lib/utils';

export const metadata: Metadata = { title: 'Copyright', alternates: { canonical: '/copyright' } };

export default function CopyrightPage() {
  return (
    <ProsePage title="Copyright" updated="December 2026">
      <h2>If you write here</h2>
      <p>Your work belongs to you. {SITE_NAME} only has permission to show it on this site and to promote it with its title, cover and a short excerpt. You can publish it elsewhere, print it, or delete it at any time.</p>
      <h2>If your work was copied here</h2>
      <p>Use the Report button on the story and choose “Copied from someone else”, or write to <ContactLink /> with:</p>
      <ul>
        <li>the address of the page on this site;</li>
        <li>where the original was published, or another way to show it is yours;</li>
        <li>your name and how to reach you;</li>
        <li>a statement that you own the work or act for the owner.</li>
      </ul>
      <p>We take copied work down while we check, and tell the person who posted it. If they show that they had the right to publish it, we restore it. Accounts that repeatedly post copied work are closed.</p>
    </ProsePage>
  );
}
