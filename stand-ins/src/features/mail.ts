// Stand-in for email when the shop takes no bookings, sells nothing and has no member prices: nothing is sent.
export type MailMessage = {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
  attachments?: Array<{ filename: string; content: string; contentType: string; contentId?: string }>;
};

export const mailOffered = false;

export function mail(): never {
  throw new Error('This shop sends no email');
}

export async function sendMail(message: MailMessage): Promise<boolean> {
  console.log(`Email not sent (this shop sends no email): ${message.subject}`);
  return false;
}

export function escapeHtml(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function businessAddress(): string | null {
  return null;
}

export function simulatedOutbox(): readonly MailMessage[] | null {
  return null;
}
