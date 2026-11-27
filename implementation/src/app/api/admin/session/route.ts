import { NextResponse, type NextRequest } from 'next/server';
import { requestRole } from '@/features/access';

// Which role the browser is signed in with: admin, staff or none.
export async function GET(request: NextRequest) {
  const role = await requestRole(request);
  return NextResponse.json({ role }, { headers: { 'Cache-Control': 'no-store' } });
}
