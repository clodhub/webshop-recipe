// The shop's icons (the icons slot: lucide-icons or tabler-icons), drawn on the server: a whole icon collection is too large to
// send to the browser, so pages hand the drawn icons to their client components (src/ui/icon.tsx).
import { renderIcon } from '../../components/icons/web/index.ts';

export const iconsOffered = true;

// The names every icon collection has (icon-collection-class's common names): the shop uses no other, so either set fits.
export type IconName = 'arrow-left' | 'arrow-right' | 'calendar' | 'check' | 'mail' | 'menu' | 'minus' | 'plus' | 'search' | 'shopping-cart' | 'user' | 'x';

// The icon's SVG markup: hidden from assistive technology without a label, named by it with one.
export function iconMarkup(name: IconName, options: { size?: number; label?: string } = {}): string {
  return renderIcon(name, options);
}
