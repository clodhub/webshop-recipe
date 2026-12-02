function assert(value, message) {
  if (!value) throw new Error(message);
}

export function exerciseForm(forms, container) {
  const submissions = [];
  const fields = [
    { name: 'email', label: 'Example email', type: 'email', required: true,
      description: 'Use an example address', messages: { required: 'Enter an email', email: 'Use a valid email' } },
    { name: 'code', label: 'Example code', required: true, pattern: '[a-z]{3,8}',
      messages: { required: 'Enter a code', pattern: 'Use three to eight letters' },
      validate: value => value === 'blocked' ? 'Choose another code' : null },
    { name: 'note', label: 'Example note', type: 'textarea', defaultValue: 'Initial note' },
    { name: 'disabled', label: 'Disabled example', disabled: true, required: true, defaultValue: 'Do not submit' },
  ];
  const handle = forms.createForm(container, {
    label: 'Example form', fields, submitLabel: 'Submit example', resetLabel: 'Reset example',
    onSubmit(values) { submissions.push(values); },
  });
  const form = container.querySelector('form');
  const control = name => [...form.elements].find(element => element.name === name);
  const set = (name, value) => {
    const node = control(name);
    const prototype = node instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(node, value);
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
  };
  assert(form.getAttribute('aria-label') === 'Example form', 'The form lacks its supplied label');
  for (const field of fields) {
    const node = control(field.name);
    assert(node.labels.length === 1 && node.labels[0].textContent === field.label, 'A field lacks its connected label');
    assert(Boolean(node.disabled) === Boolean(field.disabled), 'A disabled control is editable');
  }
  assert(control('note') instanceof HTMLTextAreaElement, 'A multiline field is not a textarea');
  const checkError = (name, message) => {
    const node = control(name);
    assert(node.getAttribute('aria-invalid') === 'true', 'An invalid control is not marked');
    const described = (node.getAttribute('aria-describedby') ?? '').split(/\s+/).map(id => document.getElementById(id));
    assert(described.some(element => element?.textContent === message && element.getAttribute('role') === 'alert'),
      'An error is not described by its control');
  };
  form.requestSubmit();
  assert(submissions.length === 0, 'Blank values reached the application');
  assert(document.activeElement === control('email'), 'The first invalid field was not focused');
  checkError('email', 'Enter an email');
  checkError('code', 'Enter a code');
  set('email', 'invalid');
  set('code', 'example');
  form.requestSubmit();
  assert(submissions.length === 0, 'An invalid email reached the application');
  checkError('email', 'Use a valid email');
  set('email', 'example@example.test');
  set('code', 'blocked');
  form.requestSubmit();
  assert(submissions.length === 0, 'A custom validation failure reached the application');
  assert(document.activeElement === control('code'), 'The custom-invalid field was not focused');
  checkError('code', 'Choose another code');
  set('code', 'example');
  set('note', 'Changed note');
  form.requestSubmit();
  assert(submissions.length === 1, 'A valid submission did not reach the application exactly once');
  assert(JSON.stringify(submissions[0]) === JSON.stringify({ email: 'example@example.test', code: 'example', note: 'Changed note' }),
    'Submitted values changed or included a disabled field');
  assert(!form.querySelector('[aria-invalid=true]'), 'A valid submission left stale invalid-field markings');
  const second = document.createElement('div');
  container.after(second);
  const other = forms.createForm(second, { label: 'Second form', fields, submitLabel: 'Submit second', onSubmit() {} });
  const ids = [...document.querySelectorAll('input[id],textarea[id]')].map(element => element.id);
  assert(new Set(ids).size === ids.length, 'Multiple forms reuse control identifiers');
  other.destroy();
  other.destroy();
  assert(second.childNodes.length === 0, 'Destroy left rendered controls');
  let refused = false;
  try { other.values(); } catch (error) { refused = error instanceof TypeError; }
  assert(refused, 'A destroyed handle remains usable');
  second.remove();
  const occupied = document.createElement('div');
  occupied.textContent = 'Owner content';
  refused = false;
  try { forms.createForm(occupied, { label: 'Refused', fields, submitLabel: 'Submit', onSubmit() {} }); }
  catch (error) { refused = error instanceof TypeError; }
  assert(refused && occupied.textContent === 'Owner content', 'Mounting overwrote existing content');
  const asynchronous = document.createElement('div');
  container.after(asynchronous);
  let asynchronousSubmissions = 0;
  const asynchronousForm = forms.createForm(asynchronous, {
    label: 'Refused asynchronous validation', submitLabel: 'Submit',
    fields: [{ name: 'value', label: '<img src=x onerror=alert(1)>', validate: () => Promise.resolve(null) }],
    onSubmit() { asynchronousSubmissions++; },
  });
  assert(!asynchronous.querySelector('img,script'), 'A label became executable markup');
  refused = false;
  try { asynchronousForm.submit(); } catch (error) { refused = error instanceof TypeError; }
  assert(refused && asynchronousSubmissions === 0, 'Asynchronous validation reached the application');
  asynchronousForm.destroy();
  asynchronous.remove();
  handle.reset();
  assert(handle.values().email === '' && handle.values().code === '' && handle.values().note === 'Initial note',
    'Reset did not restore initial values');
  assert(!form.querySelector('[role=alert],[aria-invalid=true]'), 'Reset left errors');
  set('email', 'example@example.test');
  set('code', 'example');
  control('email').focus();
  return {
    handle, form,
    result: { blankBlocked: true, emailBlocked: true, customFailureBlocked: true, firstInvalidFocused: true,
      labelsConnected: true, errorsDescribed: true, disabledOmitted: true, multilineSupported: true,
      validSubmitCount: submissions.length, resetRestoresDefaults: true, multipleFormsDistinct: true,
      destroyClearsAndRefusesReuse: true, occupiedContainerPreserved: true,
      asynchronousValidatorRefused: true, labelMarkupEscaped: true },
    submissions,
  };
}
