import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Produces a self-contained .next/standalone server with only the
  // minimal node_modules needed at runtime. Cuts the production image
  // size dramatically and is the recommended deploy target for Docker.
  // https://nextjs.org/docs/app/api-reference/config/next-config-js/output
  output: 'standalone',
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${process.env.INTERNAL_API_URL ?? 'http://backend:4000/api'}/:path*`,
      },
    ];
  },
};

export default nextConfig;
