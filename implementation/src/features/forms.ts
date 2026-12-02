// The shop's forms (the forms slot: radix-forms or base-forms): a form the class renders in an element of its own, with its own
// bundled React. The bundle is loaded in the browser only when a page mounts a form (src/ui/form.tsx).
import type * as Forms from '../../components/forms/web/index.ts';

export type FormValues = Forms.FormValues;
export type FormField = Forms.FormField;
export type FormOptions = Forms.FormOptions;
export type FormHandle = Forms.FormHandle;

export const formsOffered = true;

export async function mountForm(container: HTMLElement, options: FormOptions): Promise<FormHandle> {
  const { createForm } = await import('../../components/forms/web/index.ts');
  return createForm(container, options);
}
