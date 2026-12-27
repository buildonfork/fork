import type { NextConfig } from 'next';
const config: NextConfig = {
  devIndicators: false,
  agentRules: false,
  outputFileTracingRoot: process.cwd(),
  // the pages show the source of the programs that run on the chain
  outputFileTracingIncludes: { '/': ['./chain/apps/*.rs'], '/apps/[id]': ['./chain/apps/*.rs'] },
  async redirects() {
    return [{ source: '/:p*', has: [{ type: 'host', value: 'www.buildonfork.com' }], destination: 'https://buildonfork.com/:p*', permanent: true }];
  },
  async headers() {
    return [
      { source: '/engine/:f*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      { source: '/:p*', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }] },
    ];
  },
};
export default config;
