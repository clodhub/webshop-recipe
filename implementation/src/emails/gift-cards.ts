// The gift card emails: the recipient's card, the buyer's confirmation, a pack for its buyer, and the shop's copy.
// Customer copies are in the card's language, the shop's copy in the default language; text from people is escaped.
import QRCode from 'qrcode';
import { createTranslator, type AbstractIntlMessages } from 'next-intl';
import { messagesFor } from '../i18n/request.ts';
import { settings } from '../config.ts';
import { catalogue, shop } from '../content/index.ts';
import { businessAddress, escapeHtml, sendMail } from '../features/mail.ts';
import { price } from '../features/money.ts';
import { defaultLocale, languageFor } from '../features/language.ts';
import { button, frame, paragraph, plainTable, table } from './frame.ts';

export type CardForEmail = {
  code: string;
  kind: 'amount' | 'item';
  amount: number;
  itemName: string;
  itemSlug: string | null;
  minutes: number | null;
  recipientName: string;
  recipientEmail: string;
  senderName: string;
  senderEmail: string;
  message: string;
  language: string;
  issuedBy: 'payment' | 'admin';
  expiresAt: Date;
  promotionId: string | null;
  discountPercent: number | null;
  sessionsTotal: number;
};

export type Text = (key: string, values?: Record<string, string | number>) => string;
type Attachment = { filename: string; content: string; contentType: string; contentId?: string };

// The texts of one area of messages/<language>/gifts.json, for code that runs outside a page (emails, payment requests).
export async function giftText(language: string, namespace: string): Promise<Text> {
  const messages = (await messagesFor(language)) as unknown as AbstractIntlMessages;
  const translate = createTranslator({ locale: language, messages }) as unknown as Text;
  return (key, values) => translate(`${namespace}.${key}`, values);
}

export function formatDate(date: Date, language: string): string {
  return new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: shop.timeZone }).format(date);
}

// What the card is, in one line: the amount, the service with its length, or the pack.
export function cardDescription(card: CardForEmail, t: Text, language: string): string {
  if (card.promotionId) {
    const values = { count: card.sessionsTotal, item: card.itemName, percent: card.discountPercent ?? 0 };
    return card.minutes ? t('describePackMinutes', { ...values, minutes: card.minutes }) : t('describePack', values);
  }
  if (card.kind === 'amount') return t('describeAmount', { amount: price(card.amount, language) });
  return card.minutes ? t('describeItemMinutes', { item: card.itemName, minutes: card.minutes }) : card.itemName;
}

// The QR code staff scan at the desk: it opens the staff desk with the card looked up.
async function deskQr(code: string): Promise<Attachment> {
  const link = `${settings.siteAddress}/admin/gift-cards?code=${encodeURIComponent(code)}`;
  const png = await QRCode.toBuffer(link, { width: 200, margin: 2, errorCorrectionLevel: 'M' });
  return { filename: 'qrcode.png', content: png.toString('base64'), contentType: 'image/png', contentId: 'qrcode' };
}

function codeBlock(code: string, label: string, note: string): string {
  return `<div style="margin:24px 0;text-align:center;">
  <p style="font-size:11px;text-transform:uppercase;letter-spacing:2px;margin:0 0 8px;">${escapeHtml(label)}</p>
  <p style="font-size:22px;font-weight:bold;font-family:'Courier New',monospace;letter-spacing:3px;margin:0;">${escapeHtml(code)}</p>
  <p style="margin:20px 0 0;"><img src="cid:qrcode" alt="" width="160" height="160" style="background:#ffffff;border-radius:8px;" /></p>
  <p style="font-size:12px;margin:8px 0 0;">${escapeHtml(note)}</p>
</div>`;
}

// Through a parameter, so the call also compiles against the mail stand-in's narrower message type.
async function send(message: { to: string; subject: string; html: string; replyTo?: string; attachments?: Attachment[] }): Promise<boolean> {
  return sendMail(message);
}

export type SentCopies = { recipient: boolean; purchaser: boolean; business: boolean };

// Every email of a card just issued: paid online, bought as a pack, or given by the shop. Never throws.
export async function sendCardEmails(card: CardForEmail, bookingLink: string | null): Promise<SentCopies> {
  const sent: SentCopies = { recipient: false, purchaser: false, business: false };
  try {
    const language = languageFor(card.language);
    const t = await giftText(language, 'GiftEmails');
    const qr = await deskQr(card.code);
    const replyTo = businessAddress() ?? undefined;
    const description = cardDescription(card, t, language);
    const until = paragraph(escapeHtml(t('validUntil', { date: formatDate(card.expiresAt, language) })));
    const book = bookingLink ? button(t('bookButton'), bookingLink) : '';
    const use = bookingLink ? t('useOnline') : shop.email ? t('useAtVisit', { email: shop.email }) : t('useAtVisitNoEmail');

    if (card.promotionId) {
      const body = [
        paragraph(escapeHtml(t('packIntro', { name: card.senderName }))),
        table([
          [escapeHtml(t('rowPack')), escapeHtml(description)],
          [escapeHtml(t('rowSessions')), escapeHtml(t('sessions', { count: card.sessionsTotal }))],
          [escapeHtml(t('rowPaid')), escapeHtml(price(card.amount, language))],
        ]),
        codeBlock(card.code, t('codeLabel'), t('qrNotePack')),
        paragraph(escapeHtml(t('usePack'))),
        book,
        until,
      ].join('');
      sent.recipient = sent.purchaser = await send({
        to: card.senderEmail, replyTo, attachments: [qr],
        subject: t('packSubject', { shop: shop.name, count: card.sessionsTotal, item: card.itemName }),
        html: frame({ heading: t('packHeading'), body }),
      });
    } else {
      const note = card.message ? `<p style="font-style:italic;text-align:center;margin:16px 0;">&ldquo;${escapeHtml(card.message)}&rdquo;</p>` : '';
      sent.recipient = await send({
        to: card.recipientEmail, replyTo, attachments: [qr],
        subject: t('recipientSubject', { sender: card.senderName, shop: shop.name }),
        html: frame({
          heading: t('recipientHeading'),
          body: [
            paragraph(escapeHtml(t('recipientIntro', { recipient: card.recipientName, sender: card.senderName }))),
            `<p style="font-size:24px;font-weight:bold;text-align:center;margin:20px 0;">${escapeHtml(description)}</p>`,
            note,
            codeBlock(card.code, t('codeLabel'), t('qrNote')),
            paragraph(escapeHtml(use)),
            book,
            until,
          ].join(''),
        }),
      });
      const rows: Array<[string, string]> = [[t('rowGift'), description]];
      if (card.issuedBy === 'payment') rows.push([t('rowPaid'), price(card.amount, language)]);
      rows.push([t('rowValid'), formatDate(card.expiresAt, language)]);
      sent.purchaser = await send({
        to: card.senderEmail, replyTo,
        subject: t('purchaserSubject', { recipient: card.recipientName }),
        html: frame({
          heading: t('purchaserHeading'),
          body: [
            paragraph(escapeHtml(t('purchaserIntro', { recipient: card.recipientName, email: card.recipientEmail }))),
            table(rows.map(([label, value]) => [escapeHtml(label), escapeHtml(value)])),
            shop.email ? paragraph(escapeHtml(t('questions', { email: shop.email }))) : '',
          ].join(''),
        }),
      });
    }

    const business = businessAddress();
    if (!business) return sent;
    const own = defaultLocale;
    const b = own === language ? t : await giftText(own, 'GiftEmails');
    // The service's name in the shop's own language; the card keeps it in the buyer's.
    const named = card.itemSlug ? { ...card, itemName: catalogue.item(card.itemSlug, own)?.title ?? card.itemName } : card;
    const gift = cardDescription(named, b, own);
    const subject = b(card.promotionId ? 'businessSubjectPack' : card.issuedBy === 'admin' ? 'businessSubjectGiven' : 'businessSubject', { gift });
    const rows: Array<[string, string]> = [
      [b('rowGift'), gift],
      [b('rowAmount'), price(card.amount, own)],
      [b('rowCode'), card.code],
      [b('rowRecipient'), `${card.recipientName} (${card.recipientEmail})`],
      [b('rowPurchaser'), `${card.senderName} (${card.senderEmail})`],
    ];
    if (card.message) rows.push([b('rowMessage'), card.message]);
    rows.push([b('rowIssuedBy'), card.issuedBy === 'payment' ? b('issuedByPayment') : b('issuedByAdmin')], [b('rowValid'), formatDate(card.expiresAt, own)],
      [b('rowLanguage'), language]);
    sent.business = await send({
      to: business,
      subject,
      html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;"><h2>${escapeHtml(subject)}</h2>${plainTable(
        rows.map(([label, value]) => [escapeHtml(label), escapeHtml(value)]),
      )}</div>`,
    });
  } catch (error) {
    console.error(`Gift card ${card.code}: emails failed:`, error);
  }
  return sent;
}
