// The web fonts of every look site-theme offers, from the font files it bundles (components/site-theme/web/fonts/, each beside its
// licence): next/font copies them into the build, so no build downloads fonts. next/font needs every path written out here. Only the
// installed look's heading and body fonts are attached, so a browser fetches only those two; none is preloaded, since every font
// named here would be. Each sets the variable site-theme's font stacks read first.
import localFont from 'next/font/local';
import { theme } from './theme.ts';

const playfair = localFont({
  src: '../../components/site-theme/web/fonts/playfairdisplay/PlayfairDisplay-Variable.ttf', weight: '400 900',
  variable: '--font-heading-loaded', display: 'swap', preload: false, adjustFontFallback: 'Times New Roman',
});
const cormorant = localFont({
  src: '../../components/site-theme/web/fonts/cormorantgaramond/CormorantGaramond-Variable.ttf', weight: '300 700',
  variable: '--font-heading-loaded', display: 'swap', preload: false, adjustFontFallback: 'Times New Roman',
});
const fraunces = localFont({
  src: '../../components/site-theme/web/fonts/fraunces/Fraunces-Variable.ttf', weight: '100 900',
  variable: '--font-heading-loaded', display: 'swap', preload: false, adjustFontFallback: 'Times New Roman',
});
const inter = localFont({
  src: '../../components/site-theme/web/fonts/inter/Inter-Variable.ttf', weight: '100 900',
  variable: '--font-body-loaded', display: 'swap', preload: false,
});
const lato = localFont({
  src: [
    { path: '../../components/site-theme/web/fonts/lato/Lato-Regular.ttf', weight: '400', style: 'normal' },
    { path: '../../components/site-theme/web/fonts/lato/Lato-Bold.ttf', weight: '700', style: 'normal' },
  ],
  variable: '--font-body-loaded', display: 'swap', preload: false,
});
const nunito = localFont({
  src: '../../components/site-theme/web/fonts/nunitosans/NunitoSans-Variable.ttf', weight: '200 1000',
  variable: '--font-body-loaded', display: 'swap', preload: false,
});

const heading: Record<string, string> = { 'Playfair Display': playfair.variable, 'Cormorant Garamond': cormorant.variable, Fraunces: fraunces.variable };
const body: Record<string, string> = { Inter: inter.variable, Lato: lato.variable, 'Nunito Sans': nunito.variable };

// A look whose first font is not here keeps its own font stack.
export const fontClasses: string = [heading[theme.font.heading[0]], body[theme.font.body[0]]].filter(Boolean).join(' ');
