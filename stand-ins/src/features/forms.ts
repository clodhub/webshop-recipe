// Stand-in for the forms when an assembly leaves out the forms slot, which every design fills: no form is mounted.
export type FormValues = Record<string, string>;
export type FormField = {
  name: string;
  label: string;
  type?: 'text' | 'email' | 'password' | 'textarea';
  description?: string;
  autocomplete?: string;
  inputMode?: 'none' | 'text' | 'tel' | 'url' | 'email' | 'numeric' | 'decimal' | 'search';
  required?: boolean;
  disabled?: boolean;
  defaultValue?: string;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  messages?: Partial<Record<'required' | 'email' | 'minLength' | 'maxLength' | 'pattern', string>>;
  validate?: (value: string, values: Readonly<FormValues>) => string | null;
};
export type FormOptions = {
  label: string; fields: readonly FormField[]; submitLabel: string; resetLabel?: string; onSubmit: (values: FormValues) => void | Promise<void>;
};
export type FormHandle = {
  values(): FormValues;
  validate(): { valid: boolean; values: FormValues; errors: Record<string, string> };
  submit(): { valid: boolean; values: FormValues; errors: Record<string, string> };
  reset(): void;
  focus(name: string): boolean;
  destroy(): void;
};

export const formsOffered = false;

export async function mountForm(_container: HTMLElement, _options: FormOptions): Promise<FormHandle> {
  throw new Error('This shop has no forms');
}
