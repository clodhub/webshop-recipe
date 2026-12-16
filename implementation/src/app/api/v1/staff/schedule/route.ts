import { revalidatePath } from 'next/cache';
import { putSchedule } from '@/api/v1/opening-hours';
import { openingHoursServices } from '../../_services/opening-hours';

export const dynamic = 'force-dynamic';

// The pages that show the opening hours are rebuilt once the hours in force change.
export async function PUT(request: Request): Promise<Response> {
  const response = await putSchedule(request, openingHoursServices('schedule-set'));
  if (response.ok) revalidatePath('/', 'layout');
  return response;
}
