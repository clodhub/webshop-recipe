import { NextResponse, type NextRequest } from 'next/server';
import { markFor, requestRole } from '@/features/access';

// Which role the browser is signed in with: admin, staff or none; and a device mark for a session that has never had one.
export async function GET(request: NextRequest) {
  const role = await requestRole(request);
  const response = NextResponse.json({ role }, { headers: { 'Cache-Control': 'no-store' } });
  const mark = await markFor(request, role);
  if (mark) response.headers.append('Set-Cookie', mark);
  return response;
}
