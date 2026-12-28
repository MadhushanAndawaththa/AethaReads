import type { Metadata } from 'next';
import Link from 'next/link';
import { ContactLink, ProsePage } from '@/components/ProsePage';

export const metadata: Metadata = { title: 'Guidelines', alternates: { canonical: '/guidelines' } };

export default function GuidelinesPage() {
  return (
    <ProsePage title="Community guidelines">
      <h2>Publish your own work</h2>
      <ul>
        <li>Post only what you wrote, or what you have permission to publish. Copying from books, Facebook pages or other sites is not allowed, even with credit. That goes for poems and song lyrics too.</li>
        <li>Translations need permission from the original author.</li>
        <li>If you used an AI tool to write a substantial part of a text, say so in its description or in your note to readers.</li>
      </ul>
      <h2>Stories can be dark, people must be safe</h2>
      <ul>
        <li>Fiction may deal with war, grief, crime and politics. Add content warnings so readers can choose.</li>
        <li>A story with sexual content must carry the “Sexual content” warning. It is then left out of all lists and opens only for readers who say they are 18 or older.</li>
        <li>Never post sexual content that involves anyone under 18, in any form.</li>
        <li>Do not promote violence or hatred against any ethnic, religious or other community.</li>
        <li>Do not write sexual or defamatory stories about real private people, or share their personal details.</li>
      </ul>
      <h2>Comments and reviews</h2>
      <ul>
        <li>Criticise the story, not the person.</li>
        <li>Mark spoilers, and do not use comments to advertise.</li>
        <li>One honest rating per reader. Do not trade or buy ratings.</li>
        <li>Found a spelling mistake? Select the words and send the writer a correction. Only the writer sees it.</li>
      </ul>
      <h2>What happens when something is reported</h2>
      <p>Every story, chapter, comment, review and profile has a Report button. A moderator looks at each report and can hide the content or suspend the account. If your story is taken down, we tell you why. If you think that is wrong, write to <ContactLink />. For copyright, see <Link href="/copyright">how to report copied work</Link>.</p>
    </ProsePage>
  );
}
