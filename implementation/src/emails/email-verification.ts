// The email that confirms a customer's address, in the customer's language: the code, and a link that enters it on the gift card
// page when the shop sells gift cards or packs.
import { createTranslator, type AbstractIntlMessages } from 'next-intl';
import { messagesFor } from '../i18n/request.ts';
import { shop } from '../content/index.ts';
import { escapeHtml, sendMail } from '../features/mail.ts';
import { languageFor } from '../features/language.ts';
import { button, frame, paragraph } from './frame.ts';

type Text = (key: string, values?: Record<string, string | number>) => string;

export async function sendVerificationEmail(input: { email: string; code: string; link: string | null; language: string; expiryMinutes: number }): Promise<boolean> {
  try {
    const language = languageFor(input.language);
    const messages = (await messagesFor(language)) as unknown as AbstractIntlMessages;
    const translate = createTranslator({ locale: language, messages }) as unknown as Text;
    const t: Text = (key, values) => translate(`VerifyEmail.${key}`, values);
    const body = [
      paragraph(escapeHtml(t(input.link === null ? 'introPlain' : 'intro', { shop: shop.name }))),
      `<p style="text-align:center;font-size:28px;font-weight:bold;font-family:'Courier New',monospace;letter-spacing:6px;margin:24px 0;">${escapeHtml(input.code)}</p>`,
      ...(input.link === null ? [] : [
        button(t('button'), input.link),
        paragraph(escapeHtml(t('linkText'))),
        `<p style="font-size:12px;word-break:break-all;margin:0 0 12px;">${escapeHtml(input.link)}</p>`,
      ]),
      paragraph(escapeHtml(t('expiry', { minutes: input.expiryMinutes }))),
      paragraph(escapeHtml(t('notYou'))),
    ].join('');
    return await sendMail({ to: input.email, subject: t('subject', { shop: shop.name, code: input.code }), html: frame({ heading: t('heading'), body }) });
  } catch (error) {
    console.error('Verification email failed:', error);
    return false;
  }
}
