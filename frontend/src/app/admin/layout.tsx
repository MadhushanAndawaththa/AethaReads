'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useI18n } from '@/components/I18nProvider';
import { MembersOnly } from '@/components/MembersOnly';
import { Empty } from '@/components/novels';

const NAV_ITEMS = [
  { href: '/admin/reports', label: 'Reports' },
  { href: '/admin/novels', label: 'Stories' },
  { href: '/admin/users', label: 'Users' },
  { href: '/admin/challenges', label: 'Challenges' },
  { href: '/admin/usage', label: 'Usage' },
  { href: '/admin/audit', label: 'History' },
  { href: '/admin/health', label: 'Health' },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <MembersOnly>
      {(user) => (user.role === 'admin'
        ? <Frame>{children}</Frame>
        : <div className="mx-auto max-w-lg px-4 py-20"><Empty title={t('notFoundTitle')}><Link href="/" className="btn-primary">{t('home')}</Link></Empty></div>)}
    </MembersOnly>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="card min-w-0 p-2 h-fit lg:sticky lg:top-20">
        <nav aria-label="Admin" className="flex flex-wrap gap-1 lg:block lg:space-y-1">
          {NAV_ITEMS.map((item) => {
            const active = pathname.startsWith(item.href);
            return (
              <Link key={item.href} href={item.href} className={`block rounded-md px-3 py-2.5 text-sm ${active ? 'bg-brand-600 text-white' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'}`}>
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
