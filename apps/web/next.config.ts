import type { NextConfig } from 'next';

// El navegador ve un solo origen: /api/* se reescribe hacia el servicio del API.
const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:8787';

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API_ORIGIN}/api/:path*` }];
  },
};

export default nextConfig;
