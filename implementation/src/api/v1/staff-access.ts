// The sign-in route of the shop API (com.clodhub/staff-access-http): a staff or admin session from the shop's PIN, as a
// bearer token for apps and the same session as a cookie for a browser, with the device's mark for its next sign-in.
import type { ErrorCode, StaffSession } from '../staff-access.ts';
import { guarded, iso, json, readBody, refuser, requestedLanguage, text, type Messages, type Role } from './http.ts';

export type StaffAccessServices = {
  // The session for the role and PIN from this request's client, as staff-access signs it: its token, its end and its cookie,
  // and the mark of the device (`device`, the one an app sent from an earlier sign-in, or a new one) with its cookie.
  login(role: Role, pin: unknown, request: Request, device: string | null): Promise<
    | { ok: true; token: string; expiresAt: Date; setCookie: string; device: string; deviceCookie: string }
    | { ok: false; status: number; code: string; retryAfter?: number }
  >;
  language(requested: string | null): string;
  messages: Messages;
};

// POST /staff/sessions {role, pin, device}
export async function postSession(request: Request, services: StaffAccessServices): Promise<Response> {
  const body = await readBody(request);
  const language = services.language(requestedLanguage(request, body));
  const refuse = refuser<ErrorCode>(services.messages, language);
  const role = body?.role;
  if ((role !== 'admin' && role !== 'staff') || typeof body?.pin !== 'string' || !body.pin) return refuse(400, 'MISSING_FIELDS');
  return guarded('Staff sign-in', refuse, async () => {
    const result = await services.login(role, body.pin, request, text(body.device) || null);
    if (!result.ok) {
      if (result.code === 'INVALID_PIN') return refuse(401, 'INVALID_PIN');
      if (result.code === 'TOO_MANY_ATTEMPTS') {
        const seconds = Math.max(1, result.retryAfter ?? 60);
        return refuse(429, 'TOO_MANY_ATTEMPTS', { minutes: Math.ceil(seconds / 60) }, { 'Retry-After': String(seconds) });
      }
      return refuse(result.code === 'NOT_CONFIGURED' ? 503 : 500, result.code === 'NOT_CONFIGURED' ? 'NOT_CONFIGURED' : 'FAILED');
    }
    const answer: StaffSession = { token: result.token, role, expiresAt: iso(result.expiresAt), device: result.device };
    const response = json(answer, 201);
    response.headers.append('Set-Cookie', result.setCookie);
    response.headers.append('Set-Cookie', result.deviceCookie);
    return response;
  });
}
