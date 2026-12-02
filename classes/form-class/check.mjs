import { assert, load } from './runtime.mjs';
import { readFileSync } from 'node:fs';

const forms = await load('web/index.ts');
const fields = [
  { name: 'email', label: 'Email', type: 'email', required: true,
    messages: { required: 'Email is required', email: 'Use an email address' } },
  { name: 'code', label: 'Code', required: true, minLength: 3, maxLength: 8,
    pattern: '[a-z]+', messages: { required: 'Code is required', minLength: 'Too short',
      maxLength: 'Too long', pattern: 'Use lowercase letters' },
    validate: value => value === 'blocked' ? 'Choose another code' : null },
  { name: 'note', label: 'Note', type: 'textarea', disabled: true, defaultValue: 'Private' },
];
const original = structuredClone(fields.map(({ validate, ...field }) => field));
assert.deepEqual(forms.validateValues(fields, {}), {
  valid: false, values: { email: '', code: '' },
  errors: { email: 'Email is required', code: 'Code is required' },
});
const check = (code, message) => {
  const result = forms.validateValues(fields, { email: 'example@example.test', code, note: 'Omit me' });
  assert.equal(result.errors.code, message);
  assert.equal(result.valid, false);
  assert.equal(Object.hasOwn(result.values, 'note'), false);
};
check('ab', 'Too short');
check('abcdefghi', 'Too long');
check('Abc', 'Use lowercase letters');
check('abc\n', 'Use lowercase letters');
check('blocked', 'Choose another code');
assert.equal(forms.validateValues(fields, { email: 'invalid', code: 'example' }).errors.email, 'Use an email address');
assert.equal(forms.validateValues(fields, { email: 'example@example.test\n', code: 'example' }).errors.email, 'Use an email address');
const valid = forms.validateValues(fields, { email: 'example@example.test', code: 'example' });
assert.deepEqual(valid, { valid: true, values: { email: 'example@example.test', code: 'example' }, errors: {} });
valid.values.code = 'changed';
assert.equal(forms.validateValues(fields, { email: 'example@example.test', code: 'example' }).values.code, 'example');
assert.deepEqual(fields.map(({ validate, ...field }) => field), original);
for (const value of [null, [], { unknown: 'value' }, { email: 12 }, { email: '\u0000' }]) {
  assert.throws(() => forms.validateValues(fields, value), TypeError);
}
for (const definition of [[], [fields[0], fields[0]], [{ name: '__proto__', label: 'Bad' }],
  [{ name: 'submit', label: 'Bad' }], [{ name: 'x', label: '' }],
  [{ name: 'x', label: 'X', type: 'file' }], [{ name: 'x', label: 'X', type: null }],
  [{ name: 'x', label: 'X', pattern: '[' }], [{ name: 'x', label: 'X', minLength: null }],
  [{ name: 'x', label: 'X', minLength: 5, maxLength: 2 }],
  [{ name: 'x', label: 'X', unknown: true }], [{ name: 'x', label: 'X', disabled: 'true' }]]) {
  assert.throws(() => forms.validateValues(definition, {}), TypeError);
}
assert.throws(() => forms.validateValues([{ name: 'x', label: 'X', validate: () => Promise.resolve(null) }], { x: 'x' }), TypeError);
assert.throws(() => forms.validateValues([{ name: 'x', label: 'X', validate: () => false }], { x: 'x' }), TypeError);
assert.equal(forms.validateValues([{ name: 'x', label: 'X', type: 'email' }], {}).valid, true);
assert.deepEqual(forms.validateValues([{ name: 'toString', label: 'Text' }], {}).values, { toString: '' });
assert.throws(() => forms.createForm(null, {}), TypeError);
const contract = JSON.parse(readFileSync(new URL('./form.json', import.meta.url), 'utf8'));
for (const attribute of ['autocomplete', 'inputMode']) {
  for (const value of contract.components.schemas.Field.properties[attribute].enum) {
    assert.equal(forms.validateValues([{ name: 'value', label: 'Value', [attribute]: value }], {}).valid, true);
  }
  for (const value of [null, 1, {}, '', 'unknown', 'email name', 'EMAIL', ' email']) {
    assert.throws(() => forms.validateValues([{ name: 'value', label: 'Value', [attribute]: value }], {}), TypeError);
  }
}
console.log('form class: validation, refusal, immutability and disabled-field checks passed');
