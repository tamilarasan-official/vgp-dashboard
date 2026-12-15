import type { NextConfig } from 'next';

const dev = process.env.NODE_ENV !== 'production';
/* Only our own scripts, styles and data; the page cannot be shown inside another site. */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self'${dev ? ' ws:' : ''}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com", // "Connect Google" redirects there
  "frame-ancestors 'none'",
].join('; ');

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
        ],
      },
    ];
  },
  // Self-contained server bundle for the Docker image (Dokploy).
  output: 'standalone',
  poweredByHeader: false,
  experimental: {
    // Tally / feedback uploads go through a server action (files up to 15 MB).
    serverActions: { bodySizeLimit: '20mb' },
  },
};

export default nextConfig;
