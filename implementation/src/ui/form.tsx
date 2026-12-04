'use client';

import { useEffect, useRef } from 'react';
import { mountForm, type FormHandle, type FormOptions } from '@/features/forms';

// The class applies no stylesheet, so the shop styles what each provider renders: the form's fields, each a label, its control,
// a description and an error (role alert), then the submit button. The fields are drawn as inputClass draws the shop's own.
const LOOK = [
  '[&_form]:space-y-4',
  '[&_label]:mb-1 [&_label]:block [&_label]:text-sm [&_label]:font-medium [&_label]:text-text-secondary',
  '[&_:is(input,textarea)]:w-full [&_:is(input,textarea)]:rounded-md [&_:is(input,textarea)]:border [&_:is(input,textarea)]:border-text-muted',
  '[&_:is(input,textarea)]:bg-surface-raised [&_:is(input,textarea)]:px-4 [&_:is(input,textarea)]:py-3 [&_:is(input,textarea)]:text-text-secondary',
  '[&_:is(input,textarea):focus-visible]:outline [&_:is(input,textarea):focus-visible]:outline-2 [&_:is(input,textarea):focus-visible]:outline-offset-2',
  '[&_:is(input,textarea):focus-visible]:outline-action-primary [&_[aria-invalid=true]]:border-status-error',
  '[&_p]:mt-1 [&_p]:text-sm [&_p]:text-text-muted [&_p[role=alert]]:text-status-error',
  '[&_button]:inline-flex [&_button]:w-full [&_button]:items-center [&_button]:justify-center [&_button]:rounded-md [&_button]:bg-action-primary',
  '[&_button]:px-5 [&_button]:py-2.5 [&_button]:font-body [&_button]:font-medium [&_button]:text-action-on-primary [&_button]:transition-colors',
  '[&_button]:duration-200 [&_button:hover]:bg-action-primary-hover [&_button:active]:bg-action-primary-pressed',
  '[&_button:disabled]:pointer-events-none [&_button:disabled]:opacity-50',
  '[&_button:focus-visible]:outline [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-offset-2 [&_button:focus-visible]:outline-action-primary',
].join(' ');

// A form of the forms slot in an element of its own, destroyed with the component, with the field named `focus` focused once it
// is made. The class takes the options when the form is made, so new texts make a new form; the latest onSubmit is always the
// one called.
export function Form({ options, focus, className = '' }: { options: FormOptions; focus?: string; className?: string }) {
  const element = useRef<HTMLDivElement>(null);
  const latest = useRef(options);
  latest.current = options;
  const focused = useRef(focus);
  focused.current = focus;
  const shape = JSON.stringify(options, (_key, value: unknown) => (typeof value === 'function' ? undefined : value));

  useEffect(() => {
    const container = element.current;
    if (!container) return;
    let handle: FormHandle | null = null;
    let gone = false;
    mountForm(container, { ...latest.current, onSubmit: (values) => latest.current.onSubmit(values) })
      .then((made) => {
        if (gone) return made.destroy();
        handle = made;
        if (focused.current) made.focus(focused.current);
      })
      .catch((error: unknown) => console.error('The form could not be shown:', error));
    return () => {
      gone = true;
      handle?.destroy();
    };
  }, [shape]);

  return <div ref={element} className={`${LOOK} ${className}`.trim()} />;
}
