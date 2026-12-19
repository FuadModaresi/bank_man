import type { NextConfig } from 'next';

/**
 * Static export is configured EXCLUSIVELY for apps/mobile so Capacitor can bundle `out/`
 * into the Android WebView without requiring a local Node.js server.
 */
const nextConfig: NextConfig = {
  output: 'export',
  images: {
    unoptimized: true,
  },
  reactStrictMode: true,
  transpilePackages: [
    '@bank-manager/backup',
    '@bank-manager/config',
    '@bank-manager/core',
    '@bank-manager/database',
    '@bank-manager/parser',
    '@bank-manager/security',
    '@bank-manager/types',
    '@bank-manager/ui',
    '@bank-manager/validation',
  ],
};

export default nextConfig;
