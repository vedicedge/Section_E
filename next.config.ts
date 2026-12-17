import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Native / WASM packages are loaded from node_modules at runtime instead of being bundled.
  serverExternalPackages: ['@electric-sql/pglite', 'pg', 'exceljs'],
  // Alerts replaced these pages (January 2027). Temporary, so phones never remember it for good.
  async redirects() {
    return [
      ...['/homework', '/announcements', '/posters'].map((source) => ({ source, destination: '/alerts', permanent: false })),
      // The Fun corner was removed at the same time.
      { source: '/fun/:path*', destination: '/', permanent: false },
    ];
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      {
        // Self-hosted fonts: the version is in the path, so a file never changes once published.
        source: '/fonts/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        // The reminders service worker must always be fresh and may control the whole site.
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
};

export default nextConfig;
