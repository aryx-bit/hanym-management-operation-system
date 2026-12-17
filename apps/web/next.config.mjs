/* global process, URL */
const isProduction = process.env.NODE_ENV === 'production';

function resolveS3Origin() {
  const mode = process.env.S3_MODE ?? 'local';
  const endpoint = process.env.S3_PUBLIC_ENDPOINT ?? process.env.S3_ENDPOINT;
  if (mode === 'local' || !endpoint) return '';
  try {
    return new URL(endpoint).origin;
  } catch {
    return '';
  }
}

const s3Origin = resolveS3Origin();

const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "img-src 'self' data: blob:" + (s3Origin ? ` ${s3Origin}` : ''),
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  `script-src 'self' 'unsafe-inline'${isProduction ? '' : " 'unsafe-eval'"}`,
  `connect-src 'self'${isProduction ? '' : ' ws: wss:'}${s3Origin ? ` ${s3Origin}` : ''}`,
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  isProduction ? 'upgrade-insecure-requests' : '',
]
  .filter(Boolean)
  .join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
  ...(isProduction
    ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' }]
    : []),
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  onDemandEntries: {
    maxInactiveAge: 30 * 60 * 1000,
    pagesBufferLength: 64,
  },
  transpilePackages: ['@hanyym/domain', '@hanyym/db', '@hanyym/ui', '@hanyym/pdf'],
  serverExternalPackages: [
    '@electric-sql/pglite',
    'postgres',
    '@react-pdf/renderer',
    '@react-pdf/textkit',
    '@react-pdf/layout',
    '@react-pdf/font',
    'fontkit',
    'pdfkit',
    'yoga-layout',
  ],
  outputFileTracingIncludes: {
    '/**': ['../../packages/db/migrations/*.sql'],
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ];
  },
  webpack: (config) => {
    // Workspace packages use NodeNext-style `.js` specifiers that resolve to
    // TypeScript sources (`./money.js` -> `./money.ts`).
    config.resolve.extensionAlias = {
      ...config.resolve.extensionAlias,
      '.js': ['.ts', '.tsx', '.js'],
      '.mjs': ['.mts', '.mjs'],
    };
    return config;
  },
};

export default nextConfig;
