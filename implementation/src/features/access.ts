// Staff and admin sign-in with the PINs the staff-access component reads from the environment. Wrong PINs are counted in the
// records store per client (staff-access: an address, an IPv6 address by its /64) and, for a browser or app that has not signed
// in before, also per role from every address together: one that has carries a signed device mark, so guessing from many
// addresses is slowed while the staff's own devices still sign in. One access per server process.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  MINIMUM_PIN_LENGTH, MINIMUM_SECRET_LENGTH, createStaffAccess, installedSettings, parseCookies, serialiseCookie, type LoginResult, type Role,
  type StaffAccess,
} from '../../components/staff-access/server/index.ts';
import { isLocal, settings } from '../config.ts';
import { clientOf } from './host.ts';
import { count, secondsUntil, uncount } from './limits.ts';
import { records } from './records.ts';

// Wrong PINs a role takes in an hour from browsers and apps without a device mark, from every address together: more than one
// address held back by staff-access can try in an hour. With them spent, such sign-ins wait for the hour to end; a device with
// a mark keeps its own limit of five in fifteen minutes.
export const UNMARKED_ATTEMPTS = 30;
const UNMARKED_SECONDS = 60 * 60;
// A device mark lasts as long as a browser keeps a cookie: 400 days.
const DEVICE_SECONDS = 400 * 86_400;
const MARK = /^([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/;
const SESSION = /^([0-9]{1,12})\.([A-Za-z0-9_-]{43})$/;
const BEARER = /^Bearer\s+\S+$/i;
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

export type SignInResult = (Extract<LoginResult, { ok: true }> & { device: string; deviceCookie: string }) | Extract<LoginResult, { ok: false }>;

const KEY = Symbol.for('shop.staff-access');
const installed = installedSettings();

// The PINs and the session secret staff-access refuses, for the check at start (instrumentation.ts): a value shorter than its
// minimum once the spaces around it are left out. An unset or blank one leaves what it opens closed.
export function accessProblems(env: Record<string, string | undefined> = process.env): string[] {
  const wanted: Array<[string, number, string]> = [
    [installed.adminPinVariable, MINIMUM_PIN_LENGTH, 'PIN'], [installed.staffPinVariable, MINIMUM_PIN_LENGTH, 'PIN'],
    [installed.sessionSecretVariable, MINIMUM_SECRET_LENGTH, 'secret'],
  ];
  return wanted.flatMap(([variable, minimum, what]) => {
    const value = env[variable]?.trim() ?? '';
    return value !== '' && value.length < minimum ? [`${variable} holds a ${what} of ${value.length} characters; it needs at least ${minimum}`] : [];
  });
}

function access(): Promise<StaffAccess> {
  const host = globalThis as unknown as Record<symbol, Promise<StaffAccess> | undefined>;
  host[KEY] ??= records()
    .then((store) => createStaffAccess({ records: store, secure: !isLocal() }))
    .catch((error: unknown) => {
      host[KEY] = undefined;
      throw error;
    });
  return host[KEY];
}

function secret(): string | null {
  const value = process.env[installed.sessionSecretVariable];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

// The key of a role's marks and of its shared count: an HMAC of the role's PIN under the session secret, as sessions are made
// from both. A new PIN or a new secret ends every mark and starts the count again; the store learns nothing of the PIN.
function pinKey(role: Role): Buffer | null {
  const key = secret();
  if (key === null) return null;
  const pin = process.env[role === 'admin' ? installed.adminPinVariable : installed.staffPinVariable]?.trim() ?? '';
  return createHmac('sha256', key).update(`pin\n${role}\n${pin}`).digest();
}

// A mark is a random id and its HMAC-SHA-256 under the role's key: nobody makes one without the secret and the PIN.
const signed = (role: Role, id: string, key: Buffer) =>
  createHmac('sha256', createHmac('sha256', key).update(`shop staff device\n${role}`).digest()).update(id).digest('base64url');

// The device a mark names for the role; null for no mark, a forged one or one made under another secret or PIN.
function deviceOf(role: Role, mark: unknown): string | null {
  const key = pinKey(role);
  const match = key && typeof mark === 'string' ? MARK.exec(mark.trim()) : null;
  if (!key || !match) return null;
  const expected = Buffer.from(signed(role, match[1], key));
  const given = Buffer.from(match[2]);
  return expected.length === given.length && timingSafeEqual(expected, given) ? match[1] : null;
}

const deviceCookieName = (role: Role) => `${role === 'admin' ? installed.adminCookie : installed.staffCookie}_device`;

// The device mark a browser sent for the role, from its cookie (sent only to the shop's /api routes).
export const markOf = (request: Request, role: Role): string | null => parseCookies(request.headers.get('cookie'))[deviceCookieName(role)] ?? null;

// A new mark for the role, and its cookie for the shop's /api routes.
function newMark(role: Role, id: string = randomBytes(16).toString('base64url')): { mark: string; cookie: string } {
  const mark = `${id}.${signed(role, id, pinKey(role) as Buffer)}`;
  return { mark, cookie: serialiseCookie(deviceCookieName(role), mark, { maxAge: DEVICE_SECONDS, httpOnly: true, secure: !isLocal(), sameSite: 'Strict', path: '/api' }) };
}

// The count that sign-ins without a mark share for a role, kept for the role's PIN: a new PIN starts it again.
const sharedKey = (role: Role) => `staff sign-in without a device mark\n${role}\n${pinKey(role)?.toString('hex') ?? ''}`;

// The token of the session a request brings for the role, found as staff-access finds it: an app's bearer token decides alone,
// else the role's cookie.
function sessionToken(request: Request, role: Role): string | null {
  const bearer = request.headers.get('authorization')?.trim() ?? '';
  if (BEARER.test(bearer)) return bearer.replace(/^Bearer\s+/i, '');
  return parseCookies(request.headers.get('cookie'))[role === 'admin' ? installed.adminCookie : installed.staffCookie] ?? null;
}

// Where the records store keeps that a session has had its device mark (by a digest), until the session ends. staff-access
// also takes a token with its end written with leading zeros, or with other values in the unused low bits of its signature's
// last character, so the key is the token in the one form staff-access writes: a copy written another way is the same session.
function markedSession(role: Role, token: string | null): { key: string; seconds: number } | null {
  const written = writtenSession(token);
  if (written === null) return null;
  const ends = Number(written.split('.')[0]);
  return { key: `staff session that has had its device mark\n${role}\n${written}`, seconds: Math.max(1, ends - Math.floor(Date.now() / 1000)) };
}

function writtenSession(token: string | null): string | null {
  const match = token === null ? null : SESSION.exec(token);
  return match === null ? null : `${Number(match[1])}.${Buffer.from(match[2], 'base64url').toString('base64url')}`;
}

// The session a request brings for the role, in the one form staff-access writes it, so a copy written another way counts as the
// same session; null without one.
export const sessionOf = (request: Request, role: Role): string | null => writtenSession(sessionToken(request, role));

// A sign-in from this request's client: the session (its token, end and cookie) and the device's mark (also as a cookie), or
// the refusal. `device` is the mark an app kept from an earlier sign-in; a browser sends its cookie.
export async function signIn(role: Role, pin: unknown, request: Request, device: string | null = null): Promise<SignInResult> {
  const current = await access();
  const given = device ?? markOf(request, role);
  const marked = deviceOf(role, given);
  const shared = sharedKey(role);
  if (marked === null && current.configured(role)) {
    const window = await count(shared, UNMARKED_SECONDS);
    if (window.count > UNMARKED_ATTEMPTS) {
      // Refused here, so no PIN was compared: the try is not kept.
      await uncount(shared);
      return { ok: false, status: 429, code: 'TOO_MANY_ATTEMPTS', retryAfter: secondsUntil(window.endsAt) };
    }
  }
  const result = await current.login(role, pin, { client: marked === null ? clientOf(request) : `device:${marked}` });
  // Only a wrong PIN that was compared uses up the shared count.
  if (marked === null && current.configured(role) && (result.ok || result.code !== 'INVALID_PIN')) await uncount(shared);
  if (!result.ok) return result;
  const session = markedSession(role, result.token);
  if (session !== null) await count(session.key, session.seconds);
  const { mark, cookie } = marked === null ? newMark(role) : newMark(role, marked);
  return { ...result, device: mark, deviceCookie: cookie };
}

// The mark cookie for a device signed in before it had one (a session from before the update to marks), so it is never held
// back with the devices that never signed in. A session has one mark in all: its sign-in's, or this one, given to the first
// request that asks with the session; a later one, from the session or a copy of it, gets none.
export async function markFor(request: Request, role: Role | null): Promise<string | null> {
  if (role === null || pinKey(role) === null || deviceOf(role, markOf(request, role)) !== null) return null;
  const session = markedSession(role, sessionToken(request, role));
  return session !== null && (await count(session.key, session.seconds)).count === 1 ? newMark(role).cookie : null;
}

const siteOrigin = new URL(settings.siteAddress).origin;

// A change asked with a staff cookie from another site's page, or from a page elsewhere on the shop's domain: SameSite=Lax keeps
// the cookie off a cross-site request in today's browsers, and this refuses the rest by the Sec-Fetch-Site or Origin header a
// browser sends. Programs that send neither, and bearer tokens, are not affected.
function fromElsewhere(request: Request): boolean {
  if (SAFE.has(request.method.toUpperCase())) return false;
  const fetched = request.headers.get('sec-fetch-site');
  if (fetched) return fetched !== 'same-origin' && fetched !== 'none';
  const origin = request.headers.get('origin');
  if (origin === null) return false;
  if (origin === siteOrigin) return false;
  const host = request.headers.get('host');
  try {
    return !host || new URL(origin).host !== host;
  } catch {
    return true;
  }
}

// The role of the request's session: an app's bearer token, else the browser's cookie when the request comes from the shop's
// own pages.
export async function requestRole(request: Request): Promise<Role | null> {
  const bearer = BEARER.test(request.headers.get('authorization')?.trim() ?? '');
  if (!bearer && fromElsewhere(request)) return null;
  return (await access()).requestRole(request);
}

export async function allowed(request: Request, role: Role): Promise<boolean> {
  const held = await requestRole(request);
  return held === 'admin' || (held === 'staff' && role === 'staff');
}

// The Set-Cookie values that end both roles' sessions in this browser; the device marks stay.
export async function signOutCookies(): Promise<string[]> {
  const current = await access();
  return [current.logout('admin'), current.logout('staff')];
}

export type { LoginResult, Role };
