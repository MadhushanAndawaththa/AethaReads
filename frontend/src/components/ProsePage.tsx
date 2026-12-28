import type { ReactNode } from 'react';

export function ProsePage({ title, updated, children }: { title: string; updated?: string; children: ReactNode }) {
  return (
    <article className="prose-page mx-auto max-w-2xl px-4 py-10" lang="en">
      <h1 className="font-display text-4xl font-extrabold leading-tight">{title}</h1>
      {updated && <p className="!mb-0 mt-2 text-sm">Last updated {updated}</p>}
      <div className="mt-6">{children}</div>
    </article>
  );
}

/** The operator's address, or a neutral phrase until one is configured. */
export function ContactLink() {
  const email = process.env.CONTACT_EMAIL;
  return email ? <a href={`mailto:${email}`}>{email}</a> : <>the site operator</>;
}
