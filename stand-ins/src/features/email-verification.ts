// Stand-in for email verification when the design leaves out the email-verification slot: buyers' addresses are not confirmed.
export const emailVerificationOffered = false;

export type VerifyFailure = { ok: false; code: string; retryAfter?: number };

export function verificationProblems(): string[] {
  return [];
}

export function clientOf(_request: Request): string {
  return 'unknown';
}

export const isAddress = (_value: unknown): boolean => false;

export async function sendVerification(_email: unknown, _language: unknown, _client: string, _options: { booking?: boolean } = {}): Promise<{ ok: true } | VerifyFailure> {
  return { ok: false, code: 'NOT_OFFERED' };
}

export async function confirmVerification(_email: unknown, _code: unknown):
  Promise<{ ok: true; email: string; token: string; expiresAt: Date; setCookie: string } | VerifyFailure> {
  return { ok: false, code: 'NOT_OFFERED' };
}

export async function verifiedAddress(_cookieHeader: string | null, _token?: string | null): Promise<string | null> {
  return null;
}

export async function tokenAddress(_token: string): Promise<{ ok: true; email: string } | { ok: false; code: 'NOT_CONFIGURED' | 'EMAIL_NOT_VERIFIED' }> {
  return { ok: false, code: 'EMAIL_NOT_VERIFIED' };
}

export async function isVerified(_cookieHeader: string | null, _email: unknown, _token?: string | null): Promise<boolean> {
  return false;
}
