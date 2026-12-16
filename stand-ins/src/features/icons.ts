// Stand-in for the icons when the design leaves out the icons slot: no icon is drawn, and an icon that stands alone shows its
// label as text (src/ui/icon.tsx).
export type IconName = 'arrow-left' | 'arrow-right' | 'calendar' | 'check' | 'mail' | 'menu' | 'minus' | 'plus' | 'search' | 'shopping-cart' | 'user' | 'x';

export const iconsOffered = false;

export function iconMarkup(_name: IconName, _options: { size?: number; label?: string } = {}): string {
  return '';
}
