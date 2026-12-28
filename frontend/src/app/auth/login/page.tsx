import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthForm } from '@/components/AuthForm';
import { getI18n } from '@/lib/i18n-server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t('signIn') };
}

export default function Page() {
  return <Suspense><AuthForm mode="login" /></Suspense>;
}
