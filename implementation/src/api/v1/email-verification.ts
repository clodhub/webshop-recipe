// The email verification routes of the shop API (com.clodhub/email-verification-http): a code sent by email, then
// confirmed, so the shop knows the address is the customer's.
import type { ErrorCode, Verified, VerificationSent } from '../email-verification.ts';
import { guarded, iso, json, readBody, refuser, requestedLanguage, text, type Messages } from './http.ts';

type Failure = { ok: false; code: string; retryAfter?: number };

export type EmailVerificationServices = {
  offered: boolean;
  send(email: unknown, language: string, client: string): Promise<{ ok: true } | Failure>;
  confirm(email: unknown, code: unknown): Promise<{ ok: true; email: string; token: string; expiresAt: Date; setCookie: string } | Failure>;
  // Who is asking, for the limit on codes per client.
  client(request: Request): string;
  language(requested: string | null): string;
  messages: Messages;
};

// POST /email-verifications {email}
export async function postVerification(request: Request, services: EmailVerificationServices): Promise<Response> {
  const body = await readBody(request);
  const language = services.language(requestedLanguage(request, body));
  const refuse = refuser<ErrorCode>(services.messages, language);
  if (!services.offered) return refuse(404, 'NOT_OFFERED');
  return guarded('Verification email', refuse, async () => {
    const result = await services.send(body?.email, language, services.client(request));
    if (result.ok) {
      const answer: VerificationSent = { email: text(body?.email).toLowerCase() };
      return json(answer);
    }
    if (result.code === 'TOO_MANY_REQUESTS') {
      const seconds = Math.max(1, result.retryAfter ?? 60);
      return refuse(429, 'TOO_MANY_REQUESTS', { minutes: Math.ceil(seconds / 60) }, { 'Retry-After': String(seconds) });
    }
    if (result.code === 'INVALID_EMAIL') return refuse(400, 'INVALID_EMAIL');
    if (result.code === 'NOT_CONFIGURED') return refuse(503, 'NOT_CONFIGURED');
    return refuse(500, result.code === 'NOT_SENT' ? 'NOT_SENT' : 'FAILED');
  });
}

// POST /email-verifications/confirm {email, code}: the token that names the address, which a browser also gets as a cookie.
export async function postConfirmation(request: Request, services: EmailVerificationServices): Promise<Response> {
  const body = await readBody(request);
  const language = services.language(requestedLanguage(request, body));
  const refuse = refuser<ErrorCode>(services.messages, language);
  if (!services.offered) return refuse(404, 'NOT_OFFERED');
  return guarded('Email confirmation', refuse, async () => {
    const result = await services.confirm(body?.email, body?.code);
    if (!result.ok) {
      if (result.code === 'INVALID_CODE') return refuse(400, 'INVALID_CODE');
      return result.code === 'NOT_CONFIGURED' ? refuse(503, 'NOT_CONFIGURED') : refuse(500, 'FAILED');
    }
    const answer: Verified = { email: result.email, verificationToken: result.token, expiresAt: iso(result.expiresAt) };
    return json(answer, 200, { 'Set-Cookie': result.setCookie });
  });
}
