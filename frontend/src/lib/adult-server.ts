import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { ADULT_COOKIE } from './adult';

export const adultAllowed = cache(async () => (await cookies()).get(ADULT_COOKIE)?.value === '1');
