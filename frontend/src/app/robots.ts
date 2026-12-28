import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/dashboard', '/admin', '/settings', '/auth/', '/library', '/offline'] },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
