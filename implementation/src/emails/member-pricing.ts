// The member emails: the member's code with their prices, the business's copy, and the notice that the prices have ended.
import QRCode from 'qrcode';
import { getTranslations } from 'next-intl/server';
import { escapeHtml } from '../features/mail.ts';
import { shop } from '../content/index.ts';
import { button, frame, paragraph, plainTable, table } from './frame.ts';

// A rule in words, as the member-pricing adapter gives it.
export type PriceSummary = {
  mode: 'discount' | 'custom' | 'mixed';
  discountPercent: number;
  allItems: boolean;
  scope: string[];
  lines: Array<{ name: string; minutes: number | null; price: string | null; discountPercent: number | null }>;
};
export type EmailContent = { subject: string; html: string; attachments?: Array<{ filename: string; content: string; contentType: string; contentId?: string }> };

type Translate = (key: string, values?: Record<string, string | number>) => string;

const QR_ID = 'member-code';

async function translator(language: string): Promise<Translate> {
  return (await getTranslations({ locale: language, namespace: 'MemberEmail' })) as unknown as Translate;
}

function longDate(date: Date, language: string): string {
  return new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: shop.timeZone }).format(date);
}

function priceRows(summary: PriceSummary, t: Translate): Array<[string, string]> {
  if (summary.mode === 'discount') {
    return [[escapeHtml(t('off', { percent: summary.discountPercent })), escapeHtml(summary.allItems ? t('allItems') : summary.scope.join(', '))]];
  }
  return summary.lines.map((line) => [
    escapeHtml(line.name),
    escapeHtml(line.price !== null ? t('fixedLine', { minutes: line.minutes ?? 0, price: line.price }) : t('off', { percent: line.discountPercent ?? 0 })),
  ]);
}

function pricesText(summary: PriceSummary, t: Translate): string {
  return priceRows(summary, t).map(([label, value]) => `${label}: ${value}`).join('; ');
}

export async function memberVoucherEmail(input: {
  language: string;
  name: string;
  code: string;
  planTitle: string;
  summary: PriceSummary;
  expiresAt: Date;
  bookingAddress: string | null;
  lookupAddress: string;
}): Promise<EmailContent> {
  const t = await translator(input.language);
  const qr = await QRCode.toBuffer(input.lookupAddress, { type: 'png', width: 200, margin: 1 });
  const subject = input.summary.mode === 'discount'
    ? t('subjectDiscount', { shop: shop.name, percent: input.summary.discountPercent })
    : t('subject', { shop: shop.name });
  const body = [
    paragraph(escapeHtml(t('granted', { shop: shop.name }))),
    paragraph(`<strong>${escapeHtml(input.planTitle)}</strong>`),
    table(priceRows(input.summary, t)),
    paragraph(escapeHtml(t('validUntil', { date: longDate(input.expiresAt, input.language) }))),
    paragraph(`${escapeHtml(t('yourCode'))}<br><strong style="font-family:'Courier New',monospace;font-size:22px;letter-spacing:3px;">${escapeHtml(input.code)}</strong>`),
    `<p style="text-align:center;margin:20px 0;"><img src="cid:${QR_ID}" alt="${escapeHtml(t('qrAlt'))}" width="160" height="160"></p>`,
    paragraph(escapeHtml(t('qrHint'))),
    paragraph(escapeHtml(t('useNote'))),
    input.bookingAddress ? button(t('book'), input.bookingAddress) : '',
  ].join('');
  return {
    subject,
    html: frame({ heading: t('hello', { name: input.name }), body }),
    attachments: [{ filename: 'member-code.png', content: qr.toString('base64'), contentType: 'image/png', contentId: QR_ID }],
  };
}

// The business's copy, in the shop's default language: a new member, or a code sent again.
export async function memberBusinessCopy(input: {
  language: string;
  name: string;
  email: string;
  memberLanguage: string;
  code: string;
  planTitle: string;
  summary: PriceSummary;
  expiresAt: Date;
  resent: boolean;
}): Promise<EmailContent> {
  const t = await translator(input.language);
  const rows: Array<[string, string]> = [
    [escapeHtml(t('member')), `${escapeHtml(input.name)} (${escapeHtml(input.email)})`],
    [escapeHtml(t('plan')), escapeHtml(input.planTitle)],
    [escapeHtml(t('prices')), pricesText(input.summary, t)],
    [escapeHtml(t('code')), `<span style="font-family:monospace;">${escapeHtml(input.code)}</span>`],
    [escapeHtml(t('validUntilLabel')), escapeHtml(longDate(input.expiresAt, input.language))],
    [escapeHtml(t('languageLabel')), escapeHtml(input.memberLanguage)],
  ];
  return {
    subject: t(input.resent ? 'businessSubjectResent' : 'businessSubject', { name: input.name, plan: input.planTitle }),
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;"><h2>${escapeHtml(t(input.resent ? 'businessHeadingResent' : 'businessHeading'))}</h2>${plainTable(rows)}</div>`,
  };
}

// Sent when staff remove a member whose code was not revoked.
export async function memberRemovalEmail(input: { language: string; name: string; planTitle: string; summary: PriceSummary; expired: boolean }): Promise<EmailContent> {
  const t = await translator(input.language);
  const body = [
    paragraph(escapeHtml(input.expired ? t('removedExpired') : t('ended'))),
    paragraph(escapeHtml(t('previousPrices', { plan: input.planTitle }))),
    table(priceRows(input.summary, t)),
    shop.email ? paragraph(escapeHtml(t('questions', { email: shop.email }))) : '',
  ].join('');
  return { subject: t('removedSubject', { shop: shop.name }), html: frame({ heading: t('hello', { name: input.name }), body }) };
}
