// The services of the email verification routes (email-verification).
import { clientOf, confirmVerification, emailVerificationOffered, sendVerification } from '@/features/email-verification';
import type { EmailVerificationServices } from '@/api/v1/email-verification';
import { errorTexts, language } from './common';

export function emailVerificationServices(operation: string): EmailVerificationServices {
  return { offered: emailVerificationOffered, send: sendVerification, confirm: confirmVerification, client: clientOf, language, messages: errorTexts(operation) };
}
