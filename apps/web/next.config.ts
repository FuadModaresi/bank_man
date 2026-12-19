import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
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
