import { revalidatePath } from 'next/cache';
import { NextResponse, type NextRequest } from 'next/server';
import { allowed } from '@/features/access';
import { setActiveSchedule } from '@/features/hours';

// The owner switches the opening hours in force ({schedule: id}); the pages showing the hours are rebuilt.
export async function PUT(request: NextRequest) {
  if (!(await allowed(request, 'admin'))) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { schedule?: unknown };
  try {
    const result = await setActiveSchedule(body.schedule as string);
    if (!result.ok) return NextResponse.json({ error: result.code }, { status: 400 });
    revalidatePath('/', 'layout');
    return NextResponse.json({ active: result.id, updatedAt: result.updatedAt.toISOString() });
  } catch (error) {
    console.error('Schedule switch failed:', error);
    return NextResponse.json({ error: 'FAILED' }, { status: 500 });
  }
}
