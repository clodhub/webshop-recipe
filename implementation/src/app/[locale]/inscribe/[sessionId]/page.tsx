import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { shop } from '@/content';
import { settings } from '@/config';
import { memberPricingOffered } from '@/features/member-pricing';
import { SignUp } from './sign-up';

type Props = { params: Promise<{ locale: string; sessionId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Members' });
  return { title: `${t('signUpTitle')} | ${shop.name}`, robots: { index: false, follow: false } };
}

// The page a sign-up link or QR code opens: the person gives a name and email, then waits for the shop to approve.
export default async function SignUpPage({ params }: Props) {
  const { locale, sessionId } = await params;
  setRequestLocale(locale);
  if (!memberPricingOffered || !settings.memberPricing) notFound();
  return <SignUp sessionId={sessionId} />;
}
