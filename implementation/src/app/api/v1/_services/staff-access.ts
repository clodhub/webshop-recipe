// The services of the sign-in route (staff-access).
import { signIn } from '@/features/access';
import type { StaffAccessServices } from '@/api/v1/staff-access';
import { errorTexts, language } from './common';

export function staffAccessServices(operation: string): StaffAccessServices {
  return { login: (role, pin, request) => signIn(role, pin, request), language, messages: errorTexts(operation) };
}
