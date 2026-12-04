import { NextResponse, type NextRequest } from 'next/server';
import { allowed } from '@/features/access';
import { filesOffered, removeFile } from '@/features/files';

const noStore = { 'Cache-Control': 'no-store' };

// Deletes one of the shop's files, for staff; pages that show it then show nothing in its place.
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ name: string }> }) {
  if (!filesOffered) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404, headers: noStore });
  if (!(await allowed(request, 'staff'))) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401, headers: noStore });
  const result = await removeFile((await params).name);
  if (result === 'NOT_CONFIGURED') return NextResponse.json({ error: result }, { status: 503, headers: noStore });
  if (result === 'missing') return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404, headers: noStore });
  return new NextResponse(null, { status: 204, headers: noStore });
}
