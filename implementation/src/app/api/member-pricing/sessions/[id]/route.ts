import type { NextRequest } from 'next/server';
import { languageFor } from '@/features/language';
import { signUpView, submitSignUp } from '@/features/member-pricing';
import { failed, guarded, json, notFound, readBody, refused } from '../../respond';

type Context = { params: Promise<{ id: string }> };

// What the sign-up page and the staff dialog show while they wait: the state, the person's details once given, the plan.
export async function GET(request: NextRequest, { params }: Context) {
  const refusal = await refused(request, null);
  if (refusal) return refusal;
  const { id } = await params;
  return guarded(async () => {
    const view = await signUpView(id, languageFor(request.nextUrl.searchParams.get('language')));
    return view ? json(view) : notFound();
  });
}

// The person's name and email: {"name", "email", "language"}.
export async function POST(request: NextRequest, { params }: Context) {
  const refusal = await refused(request, null);
  if (refusal) return refusal;
  const { id } = await params;
  const body = await readBody(request);
  return guarded(async () => {
    const result = await submitSignUp(id, { name: body.name, email: body.email, language: languageFor(typeof body.language === 'string' ? body.language : null) });
    return result.ok ? json({ ok: true }) : failed(result.code);
  });
}
