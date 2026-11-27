// Staff and admin sign-in with the PINs the staff-access component reads from the environment; wrong PINs are counted in the
// records store. One access per server process.
import { createStaffAccess, type LoginResult, type Role, type StaffAccess } from '../../components/staff-access/server/index.ts';
import { isLocal } from '../config.ts';
import { clientOf } from '../lib/client.ts';
import { records } from './records.ts';

const KEY = Symbol.for('shop.staff-access');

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

// A sign-in from this request's client: the session (its token, end and cookie), or the refusal.
export async function signIn(role: Role, pin: unknown, request: Request): Promise<LoginResult> {
  return (await access()).login(role, pin, { client: clientOf(request) });
}

// The role of the request's session: an app's bearer token, else the browser's cookie.
export async function requestRole(request: Request): Promise<Role | null> {
  return (await access()).requestRole(request);
}

export async function allowed(request: Request, role: Role): Promise<boolean> {
  return (await access()).requestAllows(request, role);
}

// The Set-Cookie values that end both roles' sessions in this browser.
export async function signOutCookies(): Promise<string[]> {
  const current = await access();
  return [current.logout('admin'), current.logout('staff')];
}

export type { LoginResult, Role };
