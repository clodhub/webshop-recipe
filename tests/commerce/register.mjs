import { registerHooks } from 'node:module';

const root = new URL('../../../../', import.meta.url);
const slots = { payments: 'stripe-payments', mail: 'resend-mail', records: 'memory-records',
  capacity: 'capacity-reservations', state: 'sqlite-state', 'native-payments': 'stripe-payments', theme: 'theme-noir' };
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL && specifier.startsWith('.')) {
      const target = new URL(specifier, context.parentURL);
      const match = /\/recipes\/(?:webshop|booking-recipe)\/implementation\/(?:src\/)?components\/([^/]+)\/(web|server)\/index\.(ts|mjs)$/.exec(target.pathname);
      if (match) {
        return next(new URL(`components/${slots[match[1]] ?? match[1]}/implementation/${match[2]}/index.${match[3]}`, root).href, context);
      }
    }
    return next(specifier, context);
  },
});
