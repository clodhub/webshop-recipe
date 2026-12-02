import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost';
type Size = 'sm' | 'md' | 'lg';

const variantClasses: Record<Variant, string> = {
  primary: 'bg-action-primary text-action-on-primary hover:bg-action-primary-hover active:bg-action-primary-pressed',
  secondary: 'border border-action-primary text-action-primary hover:bg-action-primary hover:text-action-on-primary',
  ghost: 'text-action-primary hover:text-action-primary-hover hover:bg-surface-raised',
};

const sizeClasses: Record<Size, string> = {
  sm: 'px-3 py-1.5 text-sm',
  md: 'px-5 py-2.5 text-base',
  lg: 'px-7 py-3.5 text-lg',
};

const base =
  'inline-flex items-center justify-center font-body font-medium rounded-md transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action-primary disabled:opacity-50 disabled:pointer-events-none';

export function buttonClasses(variant: Variant = 'primary', size: Size = 'md', extra = ''): string {
  return `${base} ${variantClasses[variant]} ${sizeClasses[size]} ${extra}`.trim();
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  children: ReactNode;
}

export function Button({ variant = 'primary', size = 'md', children, className = '', ...props }: ButtonProps) {
  return (
    <button className={buttonClasses(variant, size, className)} {...props}>
      {children}
    </button>
  );
}

export function ButtonLink({ href, variant = 'primary', size = 'md', children, className = '' }: { href: string; variant?: Variant; size?: Size; children: ReactNode; className?: string }) {
  return (
    <a href={href} className={buttonClasses(variant, size, className)}>
      {children}
    </a>
  );
}

const paddingClasses = { sm: 'p-4', md: 'p-6', lg: 'p-8' } as const;

export function Card({ children, className = '', padding = 'md' }: { children: ReactNode; className?: string; padding?: keyof typeof paddingClasses }) {
  return <div className={`rounded-md border border-border-default bg-surface-default shadow-sm ${paddingClasses[padding]} ${className}`.trim()}>{children}</div>;
}

export function Container({ children, className = '', as: Tag = 'div' }: { children: ReactNode; className?: string; as?: 'div' | 'section' | 'main' | 'article' }) {
  return <Tag className={`mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 ${className}`.trim()}>{children}</Tag>;
}

const colClasses = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 sm:grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
  4: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
} as const;
const gapClasses = { sm: 'gap-4', md: 'gap-6', lg: 'gap-8' } as const;

export function Grid({ children, cols = 3, gap = 'md', className = '' }: { children: ReactNode; cols?: keyof typeof colClasses; gap?: keyof typeof gapClasses; className?: string }) {
  return <div className={`grid ${colClasses[cols]} ${gapClasses[gap]} ${className}`.trim()}>{children}</div>;
}

export function SectionHeading({ children, as: Tag = 'h2', accent = true, className = '' }: { children: ReactNode; as?: 'h1' | 'h2' | 'h3' | 'h4'; accent?: boolean; className?: string }) {
  const size = Tag === 'h1' ? 'text-4xl md:text-5xl' : Tag === 'h2' ? 'text-3xl md:text-4xl' : Tag === 'h3' ? 'text-2xl md:text-3xl' : 'text-xl md:text-2xl';
  const centred = className.includes('text-center');
  return (
    <Tag className={`font-heading font-bold text-text-secondary ${size} ${className}`.trim()}>
      {children}
      {accent && <span className={`mt-3 block h-1 w-16 rounded-full bg-action-primary ${centred ? 'mx-auto' : ''}`} aria-hidden="true" />}
    </Tag>
  );
}

export function HeroSection({ headline, subheadline, cta, imageSrc, imageAlt = '' }: { headline: string; subheadline?: string; cta?: ReactNode; imageSrc?: string; imageAlt?: string }) {
  return (
    <section className="relative flex min-h-[70vh] items-center justify-center overflow-hidden">
      {imageSrc && <img src={imageSrc} alt={imageAlt} className="absolute inset-0 h-full w-full object-cover" />}
      <div className="absolute inset-0 bg-surface-base opacity-70" aria-hidden="true" />
      <div className="relative z-10 mx-auto max-w-3xl px-4 text-center">
        <h1 className="font-heading text-4xl font-bold text-text-secondary md:text-5xl lg:text-6xl">{headline}</h1>
        {subheadline && <p className="mt-4 text-lg text-text-muted md:text-xl">{subheadline}</p>}
        {cta && <div className="mt-8">{cta}</div>}
      </div>
    </section>
  );
}

export function PricingTable({ rows, labels }: { rows: Array<{ label: string; price: string }>; labels: { option: string; price: string } }) {
  return (
    <table className="w-full text-left">
      <thead>
        <tr className="border-b border-border-default">
          <th className="py-3 text-sm font-medium text-text-muted">{labels.option}</th>
          <th className="py-3 text-right text-sm font-medium text-text-muted">{labels.price}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={`${row.label}-${row.price}`} className="border-b border-border-default last:border-0">
            <td className="py-3 text-text-secondary">{row.label}</td>
            <td className="py-3 text-right font-medium text-action-primary">{row.price}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function TestimonialCard({ quote, name, rating, ratingLabel }: { quote: string; name: string; rating?: number; ratingLabel?: string }) {
  return (
    <blockquote className="rounded-md border border-border-default bg-surface-default p-6">
      {rating != null && (
        <div className="mb-3 flex gap-1" aria-label={ratingLabel}>
          {Array.from({ length: 5 }, (_, index) => (
            <span key={index} className={index < rating ? 'text-action-primary' : 'text-surface-raised'} aria-hidden="true">
              ★
            </span>
          ))}
        </div>
      )}
      <p className="italic text-text-secondary">&ldquo;{quote}&rdquo;</p>
      <footer className="mt-4 text-sm font-medium text-text-muted">- {name}</footer>
    </blockquote>
  );
}

export function ItemCard({ name, description, price, href, icon }: { name: string; description: string; price: string; href: string; icon?: string | null }) {
  return (
    <a href={href} className="group flex gap-4 rounded-md border border-border-default bg-surface-default p-4 transition-colors duration-200 hover:border-action-primary">
      {icon && (
        <span className="flex h-16 w-16 flex-shrink-0 items-center justify-center rounded-xl bg-surface-raised">
          <img src={icon} alt="" loading="lazy" className="h-12 w-12" />
        </span>
      )}
      <span className="flex min-w-0 flex-col justify-center">
        <span className="font-heading text-lg font-semibold text-text-secondary transition-colors group-hover:text-action-primary">{name}</span>
        <span className="mt-1 line-clamp-2 text-sm text-text-muted">{description}</span>
        {price && <span className="mt-2 text-sm font-medium text-action-primary">{price}</span>}
      </span>
    </a>
  );
}

export function BookingCTA({ text, href, icon }: { text: string; href: string; icon?: ReactNode }) {
  return (
    <section className="bg-surface-default py-16">
      <div className="mx-auto max-w-3xl px-4 text-center">
        <ButtonLink href={href} size="lg" className="gap-3 px-8 py-4 font-semibold">
          {icon}
          {text}
        </ButtonLink>
      </div>
    </section>
  );
}

export function Notice({ tone = 'info', id, children }: { tone?: 'info' | 'success' | 'error' | 'warning'; id?: string; children: ReactNode }) {
  const colour = { info: 'border-status-info text-status-info', success: 'border-status-success text-status-success', error: 'border-status-error text-status-error', warning: 'border-status-warning text-status-warning' }[tone];
  return (
    <div id={id} role={tone === 'error' ? 'alert' : 'status'} className={`rounded-md border bg-surface-default px-4 py-3 text-sm ${colour}`}>
      {children}
    </div>
  );
}

// A control's boundary is text.muted (border.default is decorative), and status.error while the control is invalid
// (aria-invalid, with its message named by aria-describedby). Focus draws the ring of globals.css.
export const inputClass =
  'w-full rounded-md border border-text-muted bg-surface-raised px-4 py-3 text-text-secondary placeholder:text-text-muted aria-[invalid=true]:border-status-error';

// Checkboxes and radio buttons drawn by the shop: the boundary as a field's, filled with the primary colour when checked, the
// mark in its on-primary colour.
const choiceClass =
  'grid h-4 w-4 shrink-0 cursor-pointer appearance-none place-content-center border border-text-muted bg-surface-raised before:scale-0 ' +
  'before:bg-action-on-primary checked:border-action-primary checked:bg-action-primary checked:before:scale-100 ' +
  'aria-[invalid=true]:border-status-error disabled:cursor-default disabled:opacity-50';

export const checkboxClass = `${choiceClass} rounded-sm before:h-2.5 before:w-2.5 before:[clip-path:polygon(14%_44%,0_65%,50%_100%,100%_16%,80%_0%,43%_62%)]`;

export const radioClass = `${choiceClass} rounded-full before:h-1.5 before:w-1.5 before:rounded-full`;

export const labelClass = 'mb-1 block text-sm font-medium text-text-secondary';
