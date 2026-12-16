import { NextResponse } from 'next/server';
import { signOutCookies } from '@/features/access';

export async function POST() {
  const response = NextResponse.json({ role: null });
  for (const cookie of await signOutCookies()) response.headers.append('Set-Cookie', cookie);
  return response;
}
