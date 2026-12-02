import createNextIntlPlugin from 'next-intl/plugin';
import { nextConfig } from './components/site-host/server/index.ts';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// The site-host component adds the security headers for its installed site address.
export default withNextIntl(
  nextConfig({
    reactStrictMode: true,
    poweredByHeader: false,
    images: { unoptimized: true },
    serverExternalPackages: ['mongodb'],
    // A component's `new URL(path, import.meta.url)` names a folder it reads at run time (a file store's own data folder), not a
    // file for webpack to bundle.
    webpack(config) {
      config.module.parser = { ...config.module.parser, javascript: { ...config.module.parser?.javascript, url: false } };
      return config;
    },
  }),
);
