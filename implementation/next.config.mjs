import createNextIntlPlugin from 'next-intl/plugin';
import { nextConfig } from './components/site-host/server/index.ts';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// The site-host component adds the security headers for its installed site address.
export default withNextIntl(
  nextConfig({
    reactStrictMode: true,
    poweredByHeader: false,
    images: { unoptimized: true },
    serverExternalPackages: ['mongodb', 'pg'],
  }),
);
