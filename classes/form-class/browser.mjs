function assert(value, message) {
  if (!value) throw new Error(message);
}

export function exerciseForm(forms, container) {
  const submissions = [];
  const fields = [
    { name: 'email', label: 'Example email', type: 'email', required: true, autocomplete: 'email', inputMode: 'email',
      description: 'Use an example address', messages: { required: 'Enter an email', email: 'Use a valid email' } },
    { name: 'code', label: 'Example code', required: true, pattern: '[a-z]{3,8}',
      messages: { required: 'Enter a code', pattern: 'Use three to eight letters' },
      validate: value => value === 'blocked' ? 'Choose another code' : null },
    { name: 'note', label: 'Example note', type: 'textarea', defaultValue: 'Initial note', autocomplete: 'off', inputMode: 'text' },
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
    assert(node.getAttribute('autocomplete') === (field.autocomplete ?? null), 'An autofill hint changed');
    assert(node.getAttribute('inputmode') === (field.inputMode ?? null), 'An input mode changed');
  }
  assert(control('note') instanceof HTMLTextAreaElement, 'A multiline field is not a textarea');
  for (const name of ['email', 'code', 'note']) {
    assert(handle.focus(name) === true && document.activeElement === control(name), 'An enabled field was not focused');
  }
  assert(handle.focus('disabled') === false && document.activeElement === control('note'), 'A disabled field took focus');
  control('email').style.display = 'none';
  assert(handle.focus('email') === false && document.activeElement === control('note'), 'A hidden field claimed focus');
  control('email').style.display = '';
  for (const name of ['unknown', '__proto__', null, 1]) {
    let refused = false;
    try { handle.focus(name); } catch (error) { refused = error instanceof TypeError; }
    assert(refused && document.activeElement === control('note'), 'An unknown field was accepted or changed focus');
  }
  assert(!form.querySelector('[aria-invalid=true]') && submissions.length === 0, 'Focusing validated or submitted the form');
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
  assert(other.focus('email') && document.activeElement === second.querySelector('input[name=email]'),
    'Focus escaped to another form');
  assert(handle.focus('code') && document.activeElement === control('code'), 'The first form lost independent focus');
  other.destroy();
  other.destroy();
  assert(second.childNodes.length === 0, 'Destroy left rendered controls');
  let refused = false;
  try { other.values(); } catch (error) { refused = error instanceof TypeError; }
  assert(refused, 'A destroyed handle remains usable');
  refused = false;
  try { other.focus('email'); } catch (error) { refused = error instanceof TypeError; }
  assert(refused, 'A destroyed handle can still focus a field');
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
      asynchronousValidatorRefused: true, labelMarkupEscaped: true, inputPurposePreserved: true,
      namedFocusPassed: true, disabledFocusRefused: true, hiddenFocusRefused: true,
      unknownFocusRefused: true, formFocusIsolated: true },
    submissions,
  };
}

export async function exerciseSubmission(forms, container) {
  const pendingContainer = document.createElement('div');
  container.after(pendingContainer);
  let release, calls = 0;
  const fields = [{ name: 'pin', label: 'Example access code', type: 'password',
    defaultValue: '1234', autocomplete: 'one-time-code', inputMode: 'numeric' }];
  const handle = forms.createForm(pendingContainer, {
    label: 'Example pending submission', fields, submitLabel: 'Submit', resetLabel: 'Reset',
    onSubmit() { calls++; return new Promise(resolve => { release = resolve; }); },
  });
  const form = pendingContainer.querySelector('form');
  const button = form.querySelector('button[type=submit]');
  assert(form.elements.pin.autocomplete === 'one-time-code' && form.elements.pin.inputMode === 'numeric',
    'The access code lost its autofill or keyboard hint');
  fields[0].autocomplete = 'off';
  fields[0].inputMode = 'text';
  const first = handle.submit();
  first.values.pin = 'changed result';
  assert(button.disabled && form.getAttribute('aria-busy') === 'true', 'Pending submission is not disabled and busy');
  form.elements.pin.value = '5678';
  assert(handle.submit().values.pin === '1234', 'A duplicate submit did not preserve its original values');
  form.requestSubmit();
  button.click();
  form.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }));
  assert(calls === 1, 'A pending submission invoked its handler twice');
  assert(form.elements.pin.autocomplete === 'one-time-code' && form.elements.pin.inputMode === 'numeric',
    'A changed definition mutated the mounted hints');
  handle.reset();
  assert(button.disabled, 'Reset allowed a duplicate pending submission');
  const otherContainer = document.createElement('div');
  pendingContainer.after(otherContainer);
  let otherCalls = 0;
  const other = forms.createForm(otherContainer, { label: 'Independent form', fields, submitLabel: 'Submit',
    onSubmit() { otherCalls++; } });
  other.submit();
  assert(otherCalls === 1, 'One pending form blocked another form');
  other.destroy();
  otherContainer.remove();
  release();
  await Promise.resolve();
  assert(!button.disabled && !form.hasAttribute('aria-busy'), 'Settled submission remains disabled or busy');
  handle.submit();
  assert(calls === 2, 'A settled form cannot be submitted again');
  handle.destroy();
  release();
  await Promise.resolve();
  assert(pendingContainer.childNodes.length === 0, 'Pending completion restored a destroyed form');
  pendingContainer.remove();

  const rejectedContainer = document.createElement('div');
  container.after(rejectedContainer);
  const failure = new Error('Example submission failure');
  const reported = [];
  const listener = event => {
    if (event.error === failure) { reported.push(event.error); event.preventDefault(); }
  };
  window.addEventListener('error', listener);
  let attempts = 0;
  const rejected = forms.createForm(rejectedContainer, { label: 'Example rejected submission', fields,
    submitLabel: 'Submit', onSubmit() { return ++attempts === 1 ? Promise.reject(failure) : Promise.resolve(); } });
  try {
    rejected.submit();
    await Promise.resolve();
    assert(reported.length === 1, 'A rejected submission was not reported exactly once');
    assert(!rejectedContainer.querySelector('button').disabled, 'Rejection left submission disabled');
    assert(attempts === 1, 'A rejected submission was retried automatically');
    rejected.submit();
    await Promise.resolve();
    assert(attempts === 2 && !rejectedContainer.querySelector('button').disabled, 'An explicit retry did not settle');
  } finally {
    window.removeEventListener('error', listener);
    rejected.destroy();
    rejectedContainer.remove();
  }
  const thrownContainer = document.createElement('div');
  container.after(thrownContainer);
  const thrown = forms.createForm(thrownContainer, { label: 'Example thrown submission', fields,
    submitLabel: 'Submit', onSubmit() { throw failure; } });
  let observed;
  try { thrown.submit(); } catch (error) { observed = error; }
  assert(observed === failure && !thrownContainer.querySelector('button').disabled,
    'A synchronous failure did not propagate and release submission');
  thrown.destroy();
  thrownContainer.remove();
  return { duplicateSubmissionBlocked: true, busyStateExposed: true, settlementReenables: true,
    resetKeepsPending: true, formsRemainIndependent: true, destroyDuringSubmissionSafe: true,
    rejectedSubmissionReported: true, explicitRetryWorks: true, synchronousFailurePropagates: true };
}
