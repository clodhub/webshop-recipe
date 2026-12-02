import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Card, Container, Notice } from '@/ui/primitives';
import { SimulatedPay } from '@/ui/simulated-pay';
import { payments, paymentsOffered } from '@/features/payments';
import { price } from '@/features/money';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ id?: string }> };

// Stands in for the payment provider's page while the site is not live: no card is asked for and no money moves.
export default async function SimulatedCheckoutPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { id } = await searchParams;
  if (!paymentsOffered) notFound();
  const client = payments();
  if (client.mode !== 'simulated' || !client.simulated || !id) notFound();
  const details = await client.simulated.details(id);
  if (!details) notFound();
  const t = await getTranslations('SimulatedCheckout');
  return (
    <main>
      <Container className="py-16">
        <Card padding="lg" className="mx-auto max-w-lg">
          <h1 className="font-heading text-2xl font-bold text-text-secondary">{t('title')}</h1>
          <div className="mt-4">
            <Notice tone="warning">{t('notice')}</Notice>
          </div>
          <ul className="mt-6 divide-y divide-border-default">
            {details.lineItems.map((line, index) => (
              <li key={index} className="flex justify-between gap-4 py-3 text-sm">
                <span className="text-text-secondary">
                  {line.name}
                  {line.quantity && line.quantity > 1 ? ` × ${line.quantity}` : ''}
                </span>
                <span className="text-action-primary">{price(line.amount * (line.quantity ?? 1), locale)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 flex justify-between border-t border-border-default pt-4 font-semibold">
            <span>{t('total')}</span>
            <span className="text-action-primary">{price(details.summary.amountTotal, locale)}</span>
          </p>
          <SimulatedPay id={id} paid={details.summary.paid} />
        </Card>
      </Container>
    </main>
  );
}
