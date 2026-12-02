import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing.ts';

export default createMiddleware(routing);

export const config = {
  // Everything but the server routes, Next.js's own files, the images, the look's fonts, the files staff upload and the two
  // files the site serves at the root: a path no page answers (with a dot or not) then reaches the shop's not-found page in a
  // known language.
  matcher: ['/((?!api|_next|_vercel|images/|theme-fonts/|files/|robots\\.txt|sitemap\\.xml).*)', '/'],
};
