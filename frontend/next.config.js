/** @type {import('next').NextConfig} */

const isDev = process.env.NODE_ENV === 'development';

// Read at build time. In production the reverse proxy sends /api and /uploads
// straight to the backend, so these rewrites matter for development only.
const BACKEND = process.env.API_INTERNAL_URL || 'http://localhost:8080';

const contentSecurityPolicy = [
  "default-src 'self'",
  // Next.js needs inline scripts for its bootstrap data; eval only while developing.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data: blob: https:",
  // Used only when a reader asks for a machine translation of a chapter.
  "connect-src 'self' https://translate.googleapis.com",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

module.exports = {
  output: 'standalone',
  poweredByHeader: false,
  // Titles and share cards go in the first HTML for everyone, not only for crawlers Next.js knows.
  htmlLimitedBots: /.*/,
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'Content-Security-Policy', value: contentSecurityPolicy },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
      { source: '/fonts/:file*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
    ];
  },
  async rewrites() {
    return ['/api', '/uploads'].map((prefix) => ({
      source: `${prefix}/:path*`,
      destination: `${BACKEND}${prefix}/:path*`,
    }));
  },
};
