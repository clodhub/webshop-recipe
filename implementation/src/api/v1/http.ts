// What every handler of the shop API shares: JSON answers, refusals with their texts, request bodies, the asked language,
// path parameters under any mount point, ETags and staff access. Nothing here knows the shop.

export type Values = Record<string, string | number>;
// The text of a refusal code in a language, for the operation the handler serves; the application chooses the texts.
export type Messages = (code: string, language: string, values?: Values) => Promise<string>;
export type Role = 'admin' | 'staff';
export type Access = 'allowed' | 'unauthorized' | 'forbidden';
// Whether the request carries a staff session (a bearer token or the cookie) good for the role.
export type Authorize = (request: Request, role: Role) => Promise<Access>;
export type Money = { value: { amountMinor: number; currency: string }; amount: number; currency: string; text: string };
export type MoneyOf = (amount: number, language: string) => Money;
export type Body = Record<string, unknown>;
export type Refuse<Code extends string> = (status: number, code: Code, values?: Values, headers?: Record<string, string>) => Promise<Response>;

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}

// A refusal: { error: { code, message } }, the message in the asked language.
export async function refusal(messages: Messages, language: string, status: number, code: string, values?: Values, headers?: Record<string, string>): Promise<Response> {
  let message: string;
  try {
    message = await messages(code, language, values);
  } catch (error) {
    console.error(`No text for ${code}:`, error);
    message = code;
  }
  return json({ error: { code, message } }, status, headers);
}

// The refusals of one request, typed by the codes of the handler's document.
export function refuser<Code extends string>(messages: Messages, language: string): Refuse<Code> {
  return (status, code, values, headers) => refusal(messages, language, status, code, values, headers);
}

// The JSON object a request carries; null when it carries none or something else.
export async function readBody(request: Request): Promise<Body | null> {
  let value: unknown;
  try {
    value = JSON.parse(await request.text());
  } catch {
    return null;
  }
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Body) : null;
}

export function query(request: Request, name: string): string | null {
  return new URL(request.url).searchParams.get(name);
}

// The language asked for: the body's `language`, else the query's; null when neither names one.
export function requestedLanguage(request: Request, body?: Body | null): string | null {
  const fromBody = body && typeof body.language === 'string' ? body.language.trim() : '';
  return fromBody || query(request, 'language');
}

export const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

// A Stripe API version, as an app's payment sheet SDK names it (2020-08-27, 2026-02-25.clover).
export const SHEET_API_VERSION = /^\d{4}-\d{2}-\d{2}(\.[a-z]+)?$/;

// The payment sheet's API version a request asks for: null for a checkout, undefined when the choice or the version is not one.
export function sheetChoice(body: Body): string | null | undefined {
  const choice = body.payment ?? 'checkout';
  if (choice === 'checkout') return null;
  if (choice !== 'sheet') return undefined;
  const version = text(body.sheetApiVersion);
  return SHEET_API_VERSION.test(version) ? version : undefined;
}

// The parameters of a route template such as /bookings/{id}/cancel, read from the end of the request's path, so a handler
// works wherever the application mounts the routes. null when the path does not end that way.
export function pathParameters(request: Request, template: string): Record<string, string> | null {
  const names: string[] = [];
  const pattern = template
    .split('/')
    .map((part) => {
      const name = /^\{(\w+)\}$/.exec(part)?.[1];
      if (!name) return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      names.push(name);
      return '([^/]+)';
    })
    .join('/');
  const match = new RegExp(`${pattern}$`).exec(new URL(request.url).pathname);
  if (!match) return null;
  const out: Record<string, string> = {};
  try {
    names.forEach((name, index) => {
      out[name] = decodeURIComponent(match[index + 1]);
    });
  } catch {
    return null;
  }
  return out;
}

// A JSON answer with an ETag; 304 when the client's copy (If-None-Match) is the same.
export async function tagged(request: Request, body: unknown): Promise<Response> {
  const payload = JSON.stringify(body);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload)));
  const tag = `"${Array.from(digest.subarray(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('')}"`;
  const headers = { ETag: tag, 'Cache-Control': 'no-cache' };
  const sent = request.headers.get('if-none-match');
  if (sent && sent.split(',').some((value) => value.trim() === '*' || value.trim().replace(/^W\//, '') === tag)) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(payload, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });
}

// 401 without a session, 403 with a staff session where the admin's is needed; null when the request may go on.
export async function staffOnly(request: Request, authorize: Authorize, role: 'staff', refuse: Refuse<'UNAUTHORIZED'>): Promise<Response | null>;
export async function staffOnly(request: Request, authorize: Authorize, role: 'admin', refuse: Refuse<'UNAUTHORIZED' | 'FORBIDDEN'>): Promise<Response | null>;
export async function staffOnly(request: Request, authorize: Authorize, role: Role, refuse: Refuse<never>): Promise<Response | null> {
  const access = await authorize(request, role);
  if (access === 'unauthorized') return refuse(401, 'UNAUTHORIZED' as never, undefined, { 'WWW-Authenticate': 'Bearer' });
  if (access === 'forbidden') return refuse(403, 'FORBIDDEN' as never);
  return null;
}

// Runs a handler's work; anything it throws is logged and answered as FAILED.
export async function guarded(label: string, refuse: Refuse<'FAILED'>, work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    console.error(`${label} failed:`, error);
    return refuse(500, 'FAILED');
  }
}

export const iso = (instant: Date | string): string => new Date(instant).toISOString();
