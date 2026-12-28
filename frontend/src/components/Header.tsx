'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { dropPress } from '@/lib/account';
import { errorText } from '@/lib/errors';
import { LOCALE_NAMES, LOCALES, type MessageKey } from '@/lib/i18n';
import type { ReadingTheme } from '@/lib/types';
import { useAuth } from './AuthProvider';
import { Avatar } from './Avatar';
import { Icon, type IconName } from './Icon';
import { useI18n } from './I18nProvider';
import { LanguageBar, useSiteLanguage } from './Languages';
import { Logo } from './Logo';
import { NotificationBell } from './NotificationBell';
import { SearchModal } from './SearchModal';
import { useTheme } from './ThemeProvider';
import { useToast } from './Toast';
import { usePopover } from './usePopover';

const THEME_KEYS: Record<ReadingTheme, MessageKey> = { light: 'themeLight', dark: 'themeDark', sepia: 'themeSepia' };

export const isReaderPath = (pathname: string) => /^\/novel\/[^/]+\/\d+/.test(pathname);

const NAV: { href: string; label: MessageKey }[] = [
  { href: '/browse', label: 'browse' },
  { href: '/rankings', label: 'rankings' },
  { href: '/challenges', label: 'challenges' },
  { href: '/library', label: 'library' },
];

export function Header() {
  const pathname = usePathname();
  const { t, locale } = useI18n();
  const { theme, setTheme } = useTheme();
  const { user, loading, unsure, logout } = useAuth();
  const { toast } = useToast();
  const chooseLanguage = useSiteLanguage();
  const [showSearch, setShowSearch] = useState(false);
  const { open: showMenu, setOpen: setShowMenu, ref: menuRef } = usePopover<HTMLDivElement>();

  useEffect(() => setShowMenu(false), [pathname, setShowMenu]);

  if (isReaderPath(pathname)) return null;

  const item = (href: string, icon: IconName, label: string) => (
    <Link href={href} className="flex items-center gap-3 rounded-md px-3 py-2.5 text-sm hover:bg-[var(--bg-hover)]">
      <Icon name={icon} className="h-4 w-4 text-[var(--text-muted)]" /> {label}
    </Link>
  );

  return (
    <>
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[100] focus:rounded focus:bg-brand-600 focus:px-3 focus:py-2 focus:text-white">
        {t('skipToContent')}
      </a>
      <LanguageBar />
      <header className="sticky top-0 z-50 border-b border-[var(--border-color)] bg-[var(--bg-primary)]">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4">
          {/* On the narrowest phones the name would push the menu off the screen. */}
          <Link href="/" className="md:mr-4" aria-label={t('home')}><Logo nameClass="max-[359px]:hidden" /></Link>

          <nav className="hidden items-center gap-1 md:flex">
            {NAV.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                aria-current={pathname.startsWith(href) ? 'page' : undefined}
                className={`rounded-md px-3 py-2 text-sm font-semibold transition-colors hover:text-[var(--text-primary)] ${pathname.startsWith(href) ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'}`}
              >
                {t(label)}
              </Link>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-1">
            <button onClick={() => setShowSearch(true)} className="flex min-w-[44px] items-center justify-center rounded-md p-2 hover:bg-[var(--bg-hover)]" aria-label={t('search')}>
              <Icon name="search" />
            </button>
            <NotificationBell key={user?.id} />
            <Link href={user && user.role !== 'reader' ? '/dashboard' : '/write'} className="btn-secondary hidden text-sm sm:inline-flex">
              <Icon name="pen" className="h-4 w-4" /> {t('write')}
            </Link>
            {/* These pages lead to each other, and keep the way back. */}
            {!loading && !unsure && !user && !/^\/auth\/(login|register|forgot-password)$/.test(pathname) && (
              <Link href={pathname === '/' || pathname.startsWith('/auth/') ? '/auth/login' : `/auth/login?next=${encodeURIComponent(pathname)}`} onClick={dropPress} className="btn-primary whitespace-nowrap text-sm">{t('signIn')}</Link>
            )}

            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setShowMenu((open) => !open)}
                aria-expanded={showMenu}
                aria-label={t('menu')}
                className="flex min-w-[44px] items-center justify-center rounded-md p-2 hover:bg-[var(--bg-hover)]"
              >
                {user ? <Avatar name={user.display_name || user.username} src={user.avatar_url} className="h-7 w-7 text-xs" /> : <Icon name="menu" />}
              </button>

              {showMenu && (
                <div className="card animate-slide-up absolute right-0 top-full mt-2 w-72 p-2 shadow-xl">
                  {user && (
                    <div className="border-b border-[var(--border-color)] pb-2 mb-2">
                      <p className="truncate px-3 py-1 font-semibold">{user.display_name || user.username}</p>
                      {item(`/user/${user.username}`, 'user', t('profile'))}
                      {user.role === 'admin' && item('/admin/reports', 'flag', t('admin'))}
                      {item('/settings', 'gear', t('settings'))}
                    </div>
                  )}
                  <div className="md:hidden">
                    {item('/rankings', 'chart', t('rankings'))}
                    {item('/challenges', 'flag', t('challenges'))}
                  </div>
                  <Choice label={t('language')}>
                    {LOCALES.map((code) => (
                      <Option key={code} on={code === locale} onClick={() => chooseLanguage(code)}><span lang={code} className="language-name">{LOCALE_NAMES[code]}</span></Option>
                    ))}
                  </Choice>
                  <Choice label={t('theme')}>
                    {(Object.keys(THEME_KEYS) as ReadingTheme[]).map((name) => (
                      <Option key={name} on={name === theme} onClick={() => setTheme(name)}>{t(THEME_KEYS[name])}</Option>
                    ))}
                  </Choice>
                  {user && (
                    <button onClick={() => logout().catch((err) => toast(errorText(err, t), 'error'))} className="mt-1 w-full rounded-md px-3 py-2 text-left text-sm text-[var(--accent)] hover:bg-[var(--bg-hover)]">
                      {t('signOut')}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>
      {showSearch && <SearchModal onClose={() => setShowSearch(false)} />}
    </>
  );
}

export function Choice({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="px-3 py-2" role="group" aria-label={label}>
      <p className="mb-1.5 text-xs text-[var(--text-muted)]">{label}</p>
      <div className="flex gap-1 rounded-md bg-[var(--bg-secondary)] p-1">{children}</div>
    </div>
  );
}

export function Option({ on, children, ...props }: { on: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={`flex-1 whitespace-nowrap rounded px-1.5 py-1.5 text-xs font-semibold transition-colors ${on ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}`}
      {...props}
    >
      {children}
    </button>
  );
}
