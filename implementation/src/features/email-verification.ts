// Email verification (the email-verification slot): a short code sent by email and kept in the records store, then a signed
// token that names the confirmed address for a while, as the browser's cookie or the API's verificationToken. Sending is
// limited per address and per client in the records store, so the limits hold across server instances.
import {
  MINIMUM_SECRET_LENGTH, createEmailVerification, installedSettings, normaliseEmail, verificationPath,
} from '../../components/email-verification/server/index.ts';
import { isLocal, settings } from '../config.ts';
import { clientKey } from './host.ts';
import { count, secondsUntil } from './limits.ts';
import { records } from './records.ts';
import { voucherCodes } from './codes.ts';
import { languageFor, pathPrefix } from './language.ts';
import { sendVerificationEmail } from '../emails/email-verification.ts';

export const emailVerificationOffered = true;

export type VerifyFailure = { ok: false; code: string; retryAfter?: number };

type Verification = ReturnType<typeof createEmailVerification>;
const KEY = Symbol.for('shop.email-verification');

// The token secret email-verification refuses, for the check at start (instrumentation.ts).
export function verificationProblems(env: Record<string, string | undefined> = process.env): string[] {
  const variable = installedSettings().tokenSecretVariable;
  const value = env[variable]?.trim() ?? '';
  return value !== '' && value.length < MINIMUM_SECRET_LENGTH ? [`${variable} holds a secret of ${value.length} characters; it needs at least ${MINIMUM_SECRET_LENGTH}`] : [];
}

function verification(): Promise<Verification> {
  const host = globalThis as unknown as Record<symbol, Promise<Verification> | undefined>;
  host[KEY] ??= records()
    .then((store) => createEmailVerification({ records: store, codes: voucherCodes() }))
    .catch((error: unknown) => {
      host[KEY] = undefined;
      throw error;
    });
  return host[KEY];
}

// Sends per address (so nobody fills someone's inbox) and per client (so nobody sends to many addresses), each window starting
// with its first send.
const LIMITS = { address: { count: 3, seconds: 15 * 60 }, client: { count: 10, seconds: 60 * 60 } };

// Who is asking, for the limit on codes per client: the client's address as the host wrote it, an IPv6 address by its /64.
export const clientOf = clientKey;

// Whether a value is an email address this component can confirm.
export const isAddress = (value: unknown): boolean => normaliseEmail(value) !== null;

// Gives the address a new code and emails it in the customer's language, with a link back to the gift card page when the shop
// sells gift cards or packs and the code is not for a booking (whose customer, like an app's, types the code).
export async function sendVerification(email: unknown, language: unknown, client: string, options: { booking?: boolean } = {}): Promise<{ ok: true } | VerifyFailure> {
  const address = normaliseEmail(email);
  if (address === null) return { ok: false, code: 'INVALID_EMAIL' };
  const service = await verification();
  if (!service.configured()) return { ok: false, code: 'NOT_CONFIGURED' };
  // Counted before the code is made, so sends asked for together cannot pass a limit.
  const windows = await Promise.all([
    count(`verification code to\n${address}`, LIMITS.address.seconds).then((window) => ({ window, limit: LIMITS.address.count })),
    count(`verification code from\n${client}`, LIMITS.client.seconds).then((window) => ({ window, limit: LIMITS.client.count })),
  ]);
  const over = windows.filter(({ window, limit }) => window.count > limit);
  if (over.length) return { ok: false, code: 'TOO_MANY_REQUESTS', retryAfter: Math.max(...over.map(({ window }) => secondsUntil(window.endsAt))) };
  const started = await service.start(address);
  if (!started.ok) return started;
  const chosen = languageFor(typeof language === 'string' ? language : null);
  const link = !options.booking && (settings.giftCards || settings.promotions) ? verificationPath(`${settings.siteAddress}${pathPrefix(chosen)}/gift-cards`, started.email, started.code) : null;
  const sent = await sendVerificationEmail({ email: started.email, code: started.code, link, language: chosen, expiryMinutes: service.settings.expiryMinutes });
  return sent ? { ok: true } : { ok: false, code: 'NOT_SENT' };
}

// Accepts the code once: the token that names the address, when it ends, and the Set-Cookie value that holds it in this browser.
export async function confirmVerification(email: unknown, code: unknown):
  Promise<{ ok: true; email: string; token: string; expiresAt: Date; setCookie: string } | VerifyFailure> {
  return (await verification()).confirm(email, code, { secure: !isLocal() });
}

// The address a request confirmed: by the token an app sends, else by this browser's cookie; null when none.
export async function verifiedAddress(cookieHeader: string | null, token?: string | null): Promise<string | null> {
  const service = await verification();
  return token ? service.verify(token) : service.verifiedEmail(cookieHeader);
}

// The address a token names, for the shop API: NOT_CONFIGURED while the shop has no token secret.
export async function tokenAddress(token: string): Promise<{ ok: true; email: string } | { ok: false; code: 'NOT_CONFIGURED' | 'EMAIL_NOT_VERIFIED' }> {
  const service = await verification();
  if (!service.configured()) return { ok: false, code: 'NOT_CONFIGURED' };
  const email = await service.verify(token);
  return email ? { ok: true, email } : { ok: false, code: 'EMAIL_NOT_VERIFIED' };
}

export async function isVerified(cookieHeader: string | null, email: unknown, token?: string | null): Promise<boolean> {
  const wanted = normaliseEmail(email);
  return wanted !== null && (await verifiedAddress(cookieHeader, token)) === wanted;
}
