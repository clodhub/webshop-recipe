import type { NextRequest } from 'next/server';
import { lookupMember, removeMember } from '@/features/member-pricing';
import { failed, guarded, json, notFound, refused } from '../../respond';

type Context = { params: Promise<{ code: string }> };

// Staff look a member up by code (the QR code in the member's email opens this lookup).
export async function GET(request: NextRequest, { params }: Context) {
  const refusal = await refused(request, 'staff');
  if (refusal) return refusal;
  const { code } = await params;
  return guarded(async () => {
    const member = await lookupMember(code);
    return member ? json(member) : notFound();
  });
}

// Removes the member; they are told unless their code had been revoked.
export async function DELETE(request: NextRequest, { params }: Context) {
  const refusal = await refused(request, 'admin');
  if (refusal) return refusal;
  const { code } = await params;
  return guarded(async () => {
    const result = await removeMember(code);
    return result.ok ? json(result) : failed(result.code);
  });
}
