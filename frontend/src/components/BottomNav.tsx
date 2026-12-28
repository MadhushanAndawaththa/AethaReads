'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { MessageKey } from '@/lib/i18n';
import { useAuth } from './AuthProvider';
import { isReaderPath } from './Header';
import { Icon, type IconName } from './Icon';
import { useI18n } from './I18nProvider';

export function BottomNav() {
  const pathname = usePathname();
  const { t } = useI18n();
  const { user } = useAuth();
  if (isReaderPath(pathname)) return null;

  const links: { href: string; label: MessageKey; icon: IconName }[] = [
    { href: '/', label: 'home', icon: 'home' },
    { href: '/browse', label: 'browse', icon: 'grid' },
    { href: '/library', label: 'library', icon: 'book' },
    { href: user && user.role !== 'reader' ? '/dashboard' : '/write', label: 'write', icon: 'pen' },
  ];

  return (
    <nav className="safe-area-bottom fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-color)] bg-[var(--bg-primary)] md:hidden">
      <div className="flex h-14">
        {links.map(({ href, label, icon }) => {
          const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
          return (
            <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={`flex flex-1 flex-col items-center justify-center gap-0.5 ${active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}`}>
              <Icon name={icon} />
              <span className="text-[11px] font-semibold">{t(label)}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
