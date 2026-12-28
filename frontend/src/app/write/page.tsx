import type { Metadata } from 'next';
import Link from 'next/link';
import { StartWriting } from '@/components/BecomeAuthor';
import { getI18n } from '@/lib/i18n-server';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('write'), description: t('writeStripBody'), alternates: { canonical: '/write' } };
}

const STEPS = {
  en: [
    ['Choose what to write', 'A poem, a short story, or a novel that grows chapter by chapter. No picture? We draw a cover from the title.'],
    ['Write a little', 'Ten lines can be a poem. A chapter of 500 to 1,500 words is something a reader finishes on the bus. Your text is saved on your device while you type.'],
    ['Publish and share', 'Send the link on WhatsApp or Facebook. Readers do not need an account, and people who follow you hear about everything new.'],
  ],
  si: [
    ['ලියන්නේ මොනවාද කියා තෝරන්න', 'කවියක්, කෙටි කතාවක් නැතිනම් පරිච්ඡේදයෙන් පරිච්ඡේදයට දිගහැරෙන නවකතාවක්. පින්තූරයක් නැත්නම් නමෙන් කවරයක් අපි සාදමු.'],
    ['ටිකක් ලියන්න', 'පේළි දහයකින් වුණත් කවියක් ලියන්න පුළුවන්. පරිච්ඡේදයකට වචන 500–1,500ක් හොඳයි: බස් එකේ යන ගමන් කියවා ඉවර කළ හැකි දිගක්. ලියන අතරේ පෙළ ඔබේ උපාංගයේ සුරැකේ.'],
    ['පළ කර බෙදාගන්න', 'සබැඳිය WhatsApp හෝ Facebook හරහා යවන්න. කියවන්න ගිණුමක් අවශ්‍ය නැහැ. ඔබ අලුත් දෙයක් පළ කළාම අනුගාමිකයන්ට දැනුම් දෙනවා.'],
  ],
  ta: [
    ['எதை எழுதுவது என்று தேர்ந்தெடுங்கள்', 'ஒரு கவிதை, ஒரு சிறுகதை, அல்லது அத்தியாயம் அத்தியாயமாக வளரும் நாவல். படம் இல்லையா? தலைப்பிலிருந்து அட்டை உருவாக்குவோம்.'],
    ['கொஞ்சம் எழுதுங்கள்', 'பத்து வரிகளே ஒரு கவிதையாகலாம். அத்தியாயத்துக்கு 500 முதல் 1,500 சொற்கள் நல்ல நீளம்: பேருந்தில் வாசித்து முடிக்கக்கூடியது. எழுதும்போதே உங்கள் கருவியில் சேமிக்கப்படும்.'],
    ['வெளியிட்டுப் பகிருங்கள்', 'இணைப்பை WhatsApp அல்லது Facebook இல் அனுப்புங்கள். வாசிக்கக் கணக்கு தேவையில்லை. நீங்கள் புதிதாக வெளியிடும்போது பின்தொடர்வோருக்கு அறிவிக்கப்படும்.'],
  ],
};

export default async function WritePage() {
  const { t, locale } = await getI18n();
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 md:py-16">
      <h1 className="font-display text-3xl font-extrabold leading-tight sm:text-4xl md:text-5xl">{t('becomeAuthorTitle')}</h1>
      <p className="mb-7 mt-3 max-w-xl text-lg leading-relaxed text-[var(--text-secondary)]">{t('becomeAuthorBody')}</p>
      <StartWriting />
      <ol className="mt-14 space-y-8">
        {STEPS[locale].map(([title, body], i) => (
          <li key={title} className="grid grid-cols-[3rem_1fr] border-t border-[var(--border-color)] pt-5">
            <span className="font-display text-3xl font-extrabold leading-none text-[var(--rating)]">{i + 1}</span>
            <div><h2 className="font-display text-2xl font-bold leading-tight">{title}</h2><p className="mt-1.5 leading-relaxed text-[var(--text-secondary)]">{body}</p></div>
          </li>
        ))}
      </ol>
      <p className="mt-10 text-sm text-[var(--text-muted)]"><Link href="/guidelines" className="link">{t('guidelines')}</Link> · <Link href="/copyright" className="link">{t('copyright')}</Link></p>
    </div>
  );
}
