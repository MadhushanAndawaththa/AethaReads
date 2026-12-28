import type { Metadata } from 'next';
import { ContactLink, ProsePage } from '@/components/ProsePage';
import { SITE_NAME } from '@/lib/utils';

export const metadata: Metadata = { title: 'Privacy', alternates: { canonical: '/privacy' } };

export default function PrivacyPage() {
  return (
    <ProsePage title="Privacy" updated="December 2026">
      <p>You can read everything on {SITE_NAME} without an account. We do not show advertising or use third-party tracking.</p>
      <h2>What we store when you have an account</h2>
      <ul>
        <li>Your email address, the name you choose, the username we make from it for the address of your profile, and a scrambled (hashed) form of your password.</li>
        <li>If you sign in with Google: your email address, the name you confirm, and the number by which Google knows your account. Google also sends us your picture, which we do not keep.</li>
        <li>What you publish: stories, comments, reviews and profile text.</li>
        <li>The stories and writers you follow, the lists you make, which chapter you reached, and the days on which you read.</li>
        <li>The languages you choose for the site and for the stories, so that your other devices have them too.</li>
        <li>When somebody signs in to your account, or tries to: the time and the internet address, for 90 days, so that misuse of an account can be found. The same goes for your former email address when you change it.</li>
        <li>What moderators decide about a story or an account, and why.</li>
        <li>If you turn on notices for a phone or computer: the address at which your browser’s maker (such as Google, Apple or Mozilla) accepts notices for that device. It is deleted when you turn notices off or sign out there.</li>
      </ul>
      <p>Your name, username, photo, profile and everything you publish are public, and so are the reading lists that you make public. Your profile page shows your stories, reviews and public lists together. We ask search engines to leave it out as long as you have not published a story. Your email address, reading history and other lists are not public. Corrections you send are shown only to the writer of the story, with your name.</p>
      <h2>What we use for every visitor</h2>
      <ul>
        <li>Your internet address, for a short time, to limit abuse. This includes limiting how many reads of a chapter count from one address.</li>
        <li>If you press the heart below a chapter without an account: a random number in a cookie, so that your heart counts once and you can take it back. We store only a scrambled form of it, which is different for every chapter. It does not tell us who you are or what else you liked.</li>
        <li>How often tools such as listening, saving for offline or translation are used each day, and how often each language is chosen. These are plain counts, with no record of who it was.</li>
        <li>Cookies that keep you signed in and remember the languages you chose and whether you want to see stories for adults. Your reading position, theme, unsaved drafts and the chapters already counted as read are kept in your browser. If you press a button that needs an account, your browser remembers it, together with the comment you may have written, so that it can be done once you have signed in: for up to 30 minutes, or for a day if you first have to confirm your email address.</li>
      </ul>
      <h2>Machine translation</h2>
      <p>If you press a translation button, your browser sends the text of that chapter to Google Translate. Nothing is sent unless you ask for a translation. Your choice is remembered for later chapters of the same story until you press “Original”.</p>
      <h2>Listening</h2>
      <p>“Listen” uses a voice of your own phone or computer. Some browsers have voices that work over the internet. If you use one of those, the text of the chapter goes to the maker of the browser.</p>
      <h2>Your choices</h2>
      <p>You can change your profile and your email address, and delete your stories and comments yourself. You can also download each of your stories as a Word file.</p>
      <p>You can delete your account yourself, at the bottom of the settings. Your profile, everything you published, your reading history, your lists and the record of your sign-ins go with it. Two things stay, without your name: the empty place of a comment that others answered, and reports you sent to the moderators.</p>
      <p>To get a copy of your other data, write to <ContactLink /> from the email address of the account. Deleted data can remain in backups for a limited time.</p>
      <h2>Who else handles data</h2>
      <p>The companies that host this site and send its email process data for us. We do not sell personal data. We share it only if the law requires it.</p>
    </ProsePage>
  );
}
