import { iconMarkup, iconsOffered, type IconName } from '@/features/icons';

// An icon of the shop's collection, for server components only: a client component receives it from its page. Beside
// visible text an icon is decorative; one that stands alone takes `label`, from the shop's texts.
export function Icon({ name, label, size = 20, className = '' }: { name: IconName; label?: string; size?: number; className?: string }) {
  if (!iconsOffered) return label ? <span className={className || undefined}>{label}</span> : null;
  return (
    <span className={`inline-flex shrink-0 ${className}`.trim()} dangerouslySetInnerHTML={{ __html: iconMarkup(name, label ? { size, label } : { size }) }} />
  );
}
