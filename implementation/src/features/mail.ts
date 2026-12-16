// Email through the mail slot (resend-mail): simulated (kept in an outbox and logged) until the site goes live.
import { createMail, escapeHtml, type MailMessage } from '../../components/mail/server/index.ts';
import { settings } from '../config.ts';
import { shop } from '../content/index.ts';

type Mail = ReturnType<typeof createMail>;

export const mailOffered = true;
const KEY = Symbol.for('shop.mail');

export function mail(): Mail {
  const host = globalThis as unknown as Record<symbol, Mail | undefined>;
  return (host[KEY] ??= createMail({ simulate: !settings.live, senderName: shop.name }));
}

// Sends and never throws: a failed email is logged, and the booking or purchase that caused it stands.
export async function sendMail(message: MailMessage): Promise<boolean> {
  try {
    const result = await mail().send(message);
    if (!result.ok) console.error(`Email "${message.subject}" not sent: ${result.code} ${result.message}`);
    else if (mail().mode === 'simulated') console.log(`Email (simulated) to ${[message.to].flat().join(', ')}: ${message.subject}`);
    return result.ok;
  } catch (error) {
    console.error(`Email "${message.subject}" failed:`, error);
    return false;
  }
}

// The business's own address for its copies (EMAIL_BUSINESS); null when it is not set, and no copy is sent.
export function businessAddress(): string | null {
  return mail().business || null;
}

// The emails the simulated client kept, newest first; null while the site is live.
export function simulatedOutbox(): readonly MailMessage[] | null {
  const client = mail();
  return client.mode === 'simulated' ? [...client.outbox()].reverse() : null;
}

export { escapeHtml };
export type { MailMessage };
