import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from './Icon';

/** The way one level up, at the top of a page. */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="-ml-1 mb-3 inline-flex max-w-full items-center gap-1 py-2 text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--accent)]">
      <Icon name="back" className="h-4 w-4 shrink-0" /> <span className="truncate">{children}</span>
    </Link>
  );
}
