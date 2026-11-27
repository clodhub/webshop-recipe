// Email verification (the email-verification slot): a short code sent by email and kept in the records store, then a signed
// token that names the confirmed address for a while, as the browser's cookie or the API's verificationToken. Sending is
// limited per address and per client, in this server process.
import { createEmailVerification, normaliseEmail, verificationPath } from '../../components/email-verification/server/index.ts';
import { isLocal, settings } from '../config.ts';
import { clientOf } from '../lib/client.ts';
import { records } from './records.ts';
import { voucherCodes } from './codes.ts';
import { languageFor, pathPrefix } from './language.ts';
import { sendVerificationEmail } from '../emails/email-verification.ts';

export const emailVerificationOffered = true;

export type VerifyFailure = { ok: false; code: string; retryAfter?: number };

type Verification = ReturnType<typeof createEmailVerification>;
const KEY = Symbol.for('shop.email-verification');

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

// Sends per address (so nobody fills someone's inbox) and per client (so nobody sends to many addresses), in a sliding
// window. Kept in this process: on a host that runs several instances each keeps its own count.
const LIMITS = { address: { count: 3, seconds: 15 * 60 }, client: { count: 10, seconds: 60 * 60 } };
const SENDS = Symbol.for('shop.email-verification.sends');

function sends(): Map<string, number[]> {
  const host = globalThis as unknown as Record<symbol, Map<string, number[]> | undefined>;
  return (host[SENDS] ??= new Map());
}

// Seconds until the key may send again; 0 when it may send now.
function waitFor(key: string, limit: { count: number; seconds: number }, now: number): number {
  const recent = (sends().get(key) ?? []).filter((at) => at > now - limit.seconds * 1000);
  if (recent.length) sends().set(key, recent);
  else sends().delete(key);
  return recent.length < limit.count ? 0 : Math.ceil((recent[0] + limit.seconds * 1000 - now) / 1000);
}

function note(key: string, now: number): void {
  const map = sends();
  map.set(key, [...(map.get(key) ?? []), now]);
  // Forget keys whose last send is older than the longest window, so the map stays small.
  if (map.size > 10_000) for (const [entry, times] of map) if (times[times.length - 1] < now - LIMITS.client.seconds * 1000) map.delete(entry);
}

export { clientOf };

// Gives the address a new code and emails it in the customer's language, with a link back to the gift card page when the shop
// sells gift cards or packs (an app's customer types the code).
export async function sendVerification(email: unknown, language: unknown, client: string): Promise<{ ok: true } | VerifyFailure> {
  const address = normaliseEmail(email);
  if (address === null) return { ok: false, code: 'INVALID_EMAIL' };
  const now = Date.now();
  const wait = Math.max(waitFor(`address:${address}`, LIMITS.address, now), waitFor(`client:${client}`, LIMITS.client, now));
  if (wait > 0) return { ok: false, code: 'TOO_MANY_REQUESTS', retryAfter: wait };
  const service = await verification();
  if (!service.configured()) return { ok: false, code: 'NOT_CONFIGURED' };
  note(`address:${address}`, now);
  note(`client:${client}`, now);
  const started = await service.start(address);
  if (!started.ok) return started;
  const chosen = languageFor(typeof language === 'string' ? language : null);
  const link = settings.giftCards || settings.promotions ? verificationPath(`${settings.siteAddress}${pathPrefix(chosen)}/gift-cards`, started.email, started.code) : null;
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
