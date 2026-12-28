'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { rememberedNext } from '@/components/AuthForm';
import { useAuth } from '@/components/AuthProvider';

/** Google sends people back here. Their session is already set. */
export default function AuthCallbackPage() {
  const { refreshUser } = useAuth();
  const router = useRouter();
  useEffect(() => { refreshUser().then(() => router.replace(rememberedNext())); }, [refreshUser, router]);
  return <div className="mx-auto max-w-sm px-4 py-20"><div className="h-32 animate-pulse rounded-lg bg-[var(--bg-secondary)]" /></div>;
}
