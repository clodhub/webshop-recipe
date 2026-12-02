// The forms slot end to end, in Chrome without a window (tests/chrome.ts), against a running shop, with the installed provider
// (radix-forms or base-forms):
//   SHOP_URL=http://localhost:3102 ADMIN_PIN=... STAFF_PIN=... [CHROME=...] node --test tests/forms.e2e.test.ts
// Three forms: the staff PIN (every staff page), the gift card desk's lookup (with gift cards or promotions) and the member
// sign-up (with member prices). For each: its texts in each of the shop's languages, the attributes of its fields, what it
// refuses before any request, submission by Enter, a second submission refused while the first is pending, and a request error
// shown below the form and recovered from. Requests are held, failed or answered in the browser, so the shop's limits count
// only the one wrong PIN sent on purpose, from a client address of its own. Giving a card emails it and a sign-up adds a member
// plan, so those tests are skipped on a live shop. Without SHOP_URL, the PINs or Chrome (CHROME, or its usual places) the file
// is skipped.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { Chrome, chromeProgram, Tab } from './chrome.ts';
import { languages, prefix, serviceWith } from './e2e-shop.ts';

const SHOP = process.env.SHOP_URL?.replace(/\/+$/, '') ?? '';
const ADMIN_PIN = process.env.ADMIN_PIN ?? '';
const STAFF_PIN = process.env.STAFF_PIN ?? '';
const PROGRAM = chromeProgram();
const RUN = Date.now().toString(36);
const site = SHOP ? await languages(SHOP, '') : null;
const main = site?.main ?? 'en';
const statusOf = async (path: string) => {
  const response = await fetch(`${SHOP}${path}`);
  await response.arrayBuffer();
  return response.status;
};
const ready = !SHOP ? 'SHOP_URL is not set'
  : !ADMIN_PIN || !STAFF_PIN ? 'ADMIN_PIN and STAFF_PIN are not set'
  : !PROGRAM ? 'Chrome was not found: set CHROME to its program' : false;
const isLive = SHOP ? ((await (await fetch(`${SHOP}/api/v1/shop`)).json()) as { live?: boolean }).live === true : false;
const deskSkip = ready || ((await statusOf('/admin/gift-cards')) === 404 ? 'the shop has no gift card desk' : false);
const signUpSkip = ready || ((await statusOf(`/inscribe/${randomUUID()}`)) === 404 ? 'the shop has no member prices'
  : isLive ? 'the shop is live: a sign-up adds a member plan to its records' : false);
const CONSENT = encodeURIComponent(JSON.stringify({ essential: true, analytics: false, marketing: false }));
// A staff page in every shop, behind the admin PIN.
const PIN_PAGE = '/admin/schedule';
const UNKNOWN = 'ZZZZ-ZZZZ-ZZZZ';

type Texts = Record<string, string> & { errors: Record<string, string>; statuses: Record<string, string> };
const texts = (language: string, file: string, area: string): Texts =>
  JSON.parse(readFileSync(new URL(`../messages/${language}/${file}.json`, import.meta.url), 'utf8'))[area];
const filled = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]));
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type FieldState = { type: string; autocomplete: string | null; inputmode: string | null; label: string | null; description: string | null; error: string | null; invalid: boolean; focused: boolean };
type FormState = { fields: Record<string, FieldState>; button: string | null; disabled: boolean; busy: boolean };

// A form in the page, found by its name, as an expression.
const formNamed = (name: string) => `[...document.querySelectorAll('form')].find((item) => item.getAttribute('aria-label') === ${JSON.stringify(name)})`;
// What a form shows: each control's type, autocomplete, inputmode, label, description and error (each connected to it), and
// its button, which the class disables while a submission is pending, with aria-busy on the form.
const stateOf = (name: string) => `(() => {
  const form = ${formNamed(name)};
  if (!form) return null;
  const fields = {};
  for (const control of form.querySelectorAll('input, textarea')) {
    const described = (control.getAttribute('aria-describedby') || '').split(/\\s+/).filter(Boolean).map((id) => document.getElementById(id)).filter(Boolean);
    fields[control.name] = {
      type: control.type, autocomplete: control.getAttribute('autocomplete'), inputmode: control.getAttribute('inputmode'),
      label: control.labels.length === 1 ? control.labels[0].textContent : null,
      description: described.find((item) => item.getAttribute('role') !== 'alert')?.textContent ?? null,
      error: described.find((item) => item.getAttribute('role') === 'alert')?.textContent ?? null,
      invalid: control.getAttribute('aria-invalid') === 'true', focused: document.activeElement === control,
    };
  }
  const button = form.querySelector('button[type=submit]');
  return { fields, button: button ? button.textContent : null, disabled: Boolean(button && button.disabled), busy: form.getAttribute('aria-busy') === 'true' };
})()`;
// An alert outside the form (or with the form gone) that says `text`.
const alertOutside = (name: string, text: string) =>
  `[...document.querySelectorAll('[role=alert]')].some((item) => !${formNamed(name)}?.contains(item) && item.textContent === ${JSON.stringify(text)})`;
const statusSays = (text: string) => `[...document.querySelectorAll('[role=status]')].some((item) => item.textContent === ${JSON.stringify(text)})`;

const formOf = (tab: Tab, name: string) => tab.evaluate<FormState | null>(stateOf(name));

// Types into a field in place of what it holds, as a keyboard does.
async function typeInto(tab: Tab, form: string, field: string, text: string): Promise<void> {
  await tab.evaluate(`(() => {
    const control = ${formNamed(form)}.elements.namedItem(${JSON.stringify(field)});
    control.focus();
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(control), 'value').set.call(control, '');
    control.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  if (text) await tab.type(text);
}

const clickSubmit = (tab: Tab, form: string) => tab.evaluate(`${formNamed(form)}.querySelector('button[type=submit]').click()`);
const submitAgain = (tab: Tab, form: string) => tab.evaluate(`${formNamed(form)}.requestSubmit()`);

// While a submission is held: the form is busy, its button disabled, and another submission sends nothing (`count` requests
// to `part` with `method` in all).
async function heldSubmission(tab: Tab, form: string, part: string, method: string, count = 1): Promise<void> {
  const pending = await formOf(tab, form);
  assert.deepEqual([pending?.busy, pending?.disabled], [true, true], 'pending: the form is busy and its button disabled');
  await submitAgain(tab, form);
  await tab.pressEnter();
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(tab.requests(part, method), count, 'a second submission while the first is pending sends nothing');
}

// Waits until the page has sent `count` requests to `part`.
async function sent(tab: Tab, part: string, count: number): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (tab.requests(part) < count && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(tab.requests(part), count, `${count} requests to ${part}`);
}

async function recovered(tab: Tab, form: string): Promise<void> {
  await tab.until(`${stateOf(form)}?.disabled === false`, 'the form takes a submission again');
  assert.equal((await formOf(tab, form))?.busy, false);
}

let chrome: Chrome | null = null;
before(() => {
  if (!ready) chrome = new Chrome(PROGRAM as string);
});
after(async () => {
  await chrome?.close();
});

// A page of the shop in a browser of its own, from a client address of its own, under each header a host writes it in (the
// owner's proxy, Netlify, Vercel), so the shop's limits count this browser's PINs apart from every other client's.
async function open(language: string, path: string): Promise<Tab> {
  const tab = await Tab.open(chrome as Chrome, SHOP, [{ name: 'shop_cookie_consent', value: CONSENT }, { name: 'NEXT_LOCALE', value: language }]);
  const address = `198.51.100.${Math.floor(Math.random() * 200) + 20}`;
  await tab.headers({ 'x-forwarded-for': address, 'x-nf-client-connection-ip': address, 'x-real-ip': address });
  assert.equal(await tab.go(`${prefix(language, main)}${path}`), 200, path);
  return tab;
}

// --- The staff PIN (src/ui/pin-gate.tsx), on a page behind the admin PIN.

test("the PIN form is in each of the shop's languages, gives its field the PIN's number pad and purpose, and refuses an empty PIN without a request", { skip: ready, timeout: 180_000 }, async () => {
  for (const language of site?.offered ?? []) {
    const t = texts(language, 'admin', 'Admin');
    const tab = await open(language, PIN_PAGE);
    try {
      await tab.until(stateOf(t.adminPin), `the ${language} PIN form`);
      const shown = (await formOf(tab, t.adminPin)) as FormState;
      assert.deepEqual(shown.fields.pin, { type: 'password', autocomplete: 'current-password', inputmode: 'numeric', label: t.adminPin, description: null, error: null, invalid: false, focused: false });
      assert.equal(shown.button, t.enter);
      await clickSubmit(tab, t.adminPin);
      await tab.until(`${stateOf(t.adminPin)}?.fields.pin.error`, `${language}: the empty PIN's error`);
      const empty = (await formOf(tab, t.adminPin)) as FormState;
      assert.deepEqual([empty.fields.pin.error, empty.fields.pin.invalid, empty.fields.pin.focused], [t.pinWrong, true, true]);
      assert.equal(tab.requests('/api/admin/login'), 0, `${language}: no sign-in was sent`);
    } finally {
      await tab.close();
    }
  }
});

test('the PIN form shows a wrong PIN, too many tries, sign-in not set up and a failed sign-in below the form, recovers after each, and signs in with Enter', { skip: ready, timeout: 120_000 }, async () => {
  const t = texts(main, 'admin', 'Admin');
  const tab = await open(main, PIN_PAGE);
  try {
    await tab.until(stateOf(t.adminPin), 'the PIN form');
    await tab.hold('*/api/admin/login*');
    const attempt = async (pin: string, settle: (id: string) => Promise<void>, shown: string) => {
      await typeInto(tab, t.adminPin, 'pin', pin);
      await tab.pressEnter();
      const held = await tab.held();
      assert.equal(held.method, 'POST');
      await settle(held.id);
      await tab.until(alertOutside(t.adminPin, shown), `"${shown}" below the form`);
      await recovered(tab, t.adminPin);
    };
    await attempt(`wrong-${RUN}`, (id) => tab.release(id), t.pinWrong);
    await attempt('123456', (id) => tab.answer(id, 429, { error: 'TOO_MANY_ATTEMPTS', retryAfter: 600 }), filled(t.pinTooMany, { minutes: 10 }));
    await attempt('123456', (id) => tab.answer(id, 503, { error: 'NOT_CONFIGURED' }), t.pinNotConfigured);
    await attempt('123456', (id) => tab.answer(id, 500, { error: 'FAILED' }), t.pinFailed);
    await attempt('123456', (id) => tab.fail(id), t.pinFailed);
    assert.equal(tab.requests('/api/admin/login', 'POST'), 5);

    await typeInto(tab, t.adminPin, 'pin', ADMIN_PIN);
    await tab.pressEnter();
    const held = await tab.held();
    await heldSubmission(tab, t.adminPin, '/api/admin/login', 'POST', 6);
    await tab.release(held.id);
    await tab.until(`!${formNamed(t.adminPin)}`, 'the page behind the PIN');
    await tab.stopHolding();
    assert.equal(tab.requests('/api/admin/login', 'POST'), 6);
  } finally {
    await tab.close();
  }
});

// --- The gift card desk's lookup (src/app/[locale]/admin/gift-cards/desk.tsx), behind the staff PIN.

// The desk in a language, signed in through its PIN form with the staff PIN and Enter, once the lookup form is shown with the
// code field focused, as the desk focuses it when it opens (handle.focus).
async function openDesk(language: string): Promise<{ tab: Tab; t: Texts }> {
  const admin = texts(language, 'admin', 'Admin');
  const t = texts(language, 'gifts', 'GiftCardDesk');
  const tab = await open(language, '/admin/gift-cards');
  await tab.until(stateOf(admin.staffPin), `the ${language} staff PIN form`);
  await typeInto(tab, admin.staffPin, 'pin', STAFF_PIN);
  await tab.pressEnter();
  await tab.until(stateOf(t.lookUpForm), `the ${language} lookup form`);
  await tab.until(`${stateOf(t.lookUpForm)}?.fields.code.focused`, `the ${language} code field focused when the desk opens`);
  return { tab, t };
}

test("the lookup form is in each of the shop's languages, has the code field focused when the desk opens, and refuses an empty code or one of the wrong form without a lookup", { skip: deskSkip, timeout: 180_000 }, async () => {
  for (const language of site?.offered ?? []) {
    const { tab, t } = await openDesk(language);
    try {
      const shown = (await formOf(tab, t.lookUpForm)) as FormState;
      const code = shown.fields.code;
      assert.deepEqual([code.type, code.autocomplete, code.label, code.error, code.focused], ['text', 'off', t.codeLabel, null, true], `${language}: the code field, focused`);
      assert.equal(shown.button, t.lookUp, `${language}: the button`);
      const [beforeExample, afterExample] = t.codeDescription.split('{example}');
      const described = new RegExp(`^${escape(beforeExample)}(X+(?:-X+)*)${escape(afterExample)}$`).exec(code.description ?? '');
      assert.ok(described, `${language}: the description "${code.description}" is the shop's "${t.codeDescription}" with the code's form`);
      const example = described[1];

      await clickSubmit(tab, t.lookUpForm);
      await tab.until(`${stateOf(t.lookUpForm)}?.fields.code.error`, `${language}: the empty code's error`);
      const empty = (await formOf(tab, t.lookUpForm)) as FormState;
      assert.deepEqual([empty.fields.code.error, empty.fields.code.invalid, empty.fields.code.focused], [t.errors.MISSING_CODE, true, true], `${language}: an empty code`);

      for (const wrong of ['ABCD-EFGH', 'ABCD-EFGH-IJK0']) {
        await typeInto(tab, t.lookUpForm, 'code', wrong);
        await clickSubmit(tab, t.lookUpForm);
        await tab.until(`${stateOf(t.lookUpForm)}?.fields.code.error === ${JSON.stringify(filled(t.codeFormat, { example }))}`, `${language}: ${wrong} refused`);
      }
      assert.equal(tab.requests('/api/gift-cards/lookup'), 0, `${language}: no lookup was sent for a code the form refused`);
    } finally {
      await tab.close();
    }
  }
});

test('a card the admin gives is found by its code typed in lower case with spaces', { skip: deskSkip || (isLive ? 'the shop is live: giving a card emails it, as only a simulated shop may' : false), timeout: 60_000 }, async (context) => {
  const signedIn = await fetch(`${SHOP}/api/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role: 'admin', pin: ADMIN_PIN }) });
  assert.equal(signedIn.status, 200);
  const cookie = signedIn.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ');
  const item = await serviceWith(SHOP, 60);
  const created = await fetch(`${SHOP}/api/gift-cards/admin-create`, {
    method: 'POST', headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ kind: 'item', itemSlug: item.slug, minutes: 60, recipientName: 'Ana Example', recipientEmail: `ana.${RUN}@example.com`,
      senderName: 'Example Shop', senderEmail: `owner.${RUN}@example.com`, message: '', language: main }),
  });
  const answer = (await created.json()) as { code?: string; error?: string };
  if (answer.error === 'NOT_OFFERED') return context.skip('the shop sells packs only: the admin gives no card');
  assert.equal(created.status, 200, JSON.stringify(answer));
  const code = String(answer.code);
  const { tab, t } = await openDesk(main);
  try {
    await typeInto(tab, t.lookUpForm, 'code', code.toLowerCase().replaceAll('-', ' '));
    await clickSubmit(tab, t.lookUpForm);
    await tab.until(`[...document.querySelectorAll('dd')].some((item) => item.textContent === ${JSON.stringify(code)})`, 'the card');
    const shown = await tab.evaluate<string[]>(`[...document.querySelectorAll('dd')].map((item) => item.textContent)`);
    assert.ok(shown.includes(t.statuses.issued), `the card is ${t.statuses.issued}: ${shown.join(' | ')}`);
    assert.equal(tab.requests('/api/gift-cards/lookup'), 1);
  } finally {
    await tab.close();
  }
});

test('an unknown code is not found, by the button and by Enter in the field', { skip: deskSkip, timeout: 60_000 }, async () => {
  const { tab, t } = await openDesk(main);
  try {
    await typeInto(tab, t.lookUpForm, 'code', UNKNOWN.toLowerCase());
    await clickSubmit(tab, t.lookUpForm);
    await tab.until(alertOutside(t.lookUpForm, t.errors.NOT_FOUND), 'not found');
    assert.equal(tab.requests('/api/gift-cards/lookup'), 1);
    assert.equal((await formOf(tab, t.lookUpForm))?.fields.code.error, null, 'a code of the right form has no error in the form');
    await typeInto(tab, t.lookUpForm, 'code', 'ABCD');
    await tab.pressEnter();
    await tab.until(`${stateOf(t.lookUpForm)}?.fields.code.invalid`, 'the refusal after Enter');
    assert.equal(tab.requests('/api/gift-cards/lookup'), 1);
    await typeInto(tab, t.lookUpForm, 'code', UNKNOWN);
    await tab.pressEnter();
    await sent(tab, '/api/gift-cards/lookup', 2);
    await tab.until(alertOutside(t.lookUpForm, t.errors.NOT_FOUND), 'not found after Enter');
    await recovered(tab, t.lookUpForm);
  } finally {
    await tab.close();
  }
});

test('a lookup refuses a second submission while pending, says it is running, and shows a failed request below the form, then recovers', { skip: deskSkip, timeout: 60_000 }, async () => {
  const { tab, t } = await openDesk(main);
  try {
    await tab.hold('*/api/gift-cards/lookup*');
    await typeInto(tab, t.lookUpForm, 'code', UNKNOWN);
    await tab.pressEnter();
    const first = await tab.held();
    await heldSubmission(tab, t.lookUpForm, '/api/gift-cards/lookup', 'GET');
    await tab.until(statusSays(t.lookingUp), `"${t.lookingUp}" outside the form`);
    await tab.fail(first.id);
    await tab.until(alertOutside(t.lookUpForm, t.errors.FAILED), 'the failed lookup below the form');
    await recovered(tab, t.lookUpForm);
    assert.equal(await tab.evaluate<boolean>(statusSays(t.lookingUp)), false, 'the lookup no longer says it is running');
    await tab.pressEnter();
    await tab.release((await tab.held()).id);
    await tab.until(alertOutside(t.lookUpForm, t.errors.NOT_FOUND), 'the lookup sent again');
    await tab.stopHolding();
    assert.equal(tab.requests('/api/gift-cards/lookup'), 2);
  } finally {
    await tab.close();
  }
});

// --- The member sign-up (src/app/[locale]/inscribe/[sessionId]/sign-up.tsx).

let plan: Promise<string> | null = null;
// A member plan for the run's sign-ups, switched on, and a new sign-up for it: its session id.
async function newSignUp(): Promise<string> {
  const signedIn = await fetch(`${SHOP}/api/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role: 'admin', pin: ADMIN_PIN }) });
  assert.equal(signedIn.status, 200);
  const cookie = signedIn.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ');
  const call = async (path: string, method: string, body: unknown) => {
    const response = await fetch(`${SHOP}${path}`, { method, headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
    return { status: response.status, json: (await response.json()) as Record<string, unknown> };
  };
  plan ??= (async () => {
    const category = (await serviceWith(SHOP, 60)).categorySlug;
    const title = Object.fromEntries(['en', 'es', 'fr', 'de'].map((language) => [language, `Forms ${language} ${RUN}`]));
    const created = await call('/api/member-pricing/plans', 'POST', { title, conditions: { en: 'For the forms test.' }, mode: 'discount', discountPercent: 10, categorySlugs: [category], validity: { amount: 6, unit: 'months' } });
    assert.equal(created.status, 201, JSON.stringify(created.json));
    assert.equal((await call(`/api/member-pricing/plans/${created.json.id}`, 'PATCH', { active: true })).json.active, true);
    return String(created.json.id);
  })();
  const opened = await call('/api/member-pricing/sessions', 'POST', { planId: await plan, language: main });
  assert.equal(opened.status, 201, JSON.stringify(opened.json));
  return String(opened.json.sessionId);
}

test("the sign-up form is in each of the shop's languages, gives its fields their purpose, and refuses a missing name or a wrong email without a request", { skip: signUpSkip, timeout: 180_000 }, async () => {
  const session = await newSignUp();
  for (const language of site?.offered ?? []) {
    const t = texts(language, 'members', 'Members');
    const tab = await open(language, `/inscribe/${session}`);
    try {
      await tab.until(stateOf(t.signUpTitle), `the ${language} sign-up form`);
      const shown = (await formOf(tab, t.signUpTitle)) as FormState;
      assert.deepEqual([shown.fields.fullName.type, shown.fields.fullName.autocomplete, shown.fields.fullName.label], ['text', 'name', t.name], `${language}: the name field`);
      assert.deepEqual([shown.fields.email.type, shown.fields.email.autocomplete, shown.fields.email.label], ['email', 'email', t.email], `${language}: the email field`);
      assert.equal(shown.button, t.submit);
      for (const [name, email] of [['', ''], ['   ', 'ana@example']]) {
        await typeInto(tab, t.signUpTitle, 'fullName', name);
        await typeInto(tab, t.signUpTitle, 'email', email);
        await clickSubmit(tab, t.signUpTitle);
        await tab.until(`${stateOf(t.signUpTitle)}?.fields.email.error`, `${language}: the errors`);
        const refused = (await formOf(tab, t.signUpTitle)) as FormState;
        assert.deepEqual([refused.fields.fullName.error, refused.fields.email.error, refused.fields.fullName.focused], [t.nameRequired, t.emailInvalid, true], `${language}: "${name}", "${email}"`);
      }
      assert.equal(tab.requests('/api/member-pricing/sessions', 'POST'), 0, `${language}: no sign-up was sent`);
    } finally {
      await tab.close();
    }
  }
});

test('a sign-up sent with Enter refuses a second submission while pending, shows a failed request below the form, recovers, and then waits for the shop', { skip: signUpSkip, timeout: 60_000 }, async () => {
  const t = texts(main, 'members', 'Members');
  const session = await newSignUp();
  const tab = await open(main, `/inscribe/${session}`);
  try {
    await tab.until(stateOf(t.signUpTitle), 'the sign-up form');
    await tab.hold(`*/api/member-pricing/sessions/${session}*`);
    await typeInto(tab, t.signUpTitle, 'fullName', 'Ana Example');
    await typeInto(tab, t.signUpTitle, 'email', `Ana.${RUN}@Example.com`);
    await tab.pressEnter();
    const first = await tab.held();
    assert.equal(first.method, 'POST');
    await heldSubmission(tab, t.signUpTitle, '/api/member-pricing/sessions', 'POST');
    await tab.until(statusSays(t.submitting), `"${t.submitting}" outside the form`);
    await tab.fail(first.id);
    await tab.until(alertOutside(t.signUpTitle, t.errors.default), 'the failed sign-up below the form');
    await recovered(tab, t.signUpTitle);
    await tab.pressEnter();
    const second = await tab.held();
    assert.equal(second.method, 'POST');
    await tab.release(second.id);
    const reload = await tab.held();
    assert.equal(reload.method, 'GET', 'the page reads the sign-up again');
    await tab.release(reload.id);
    await tab.stopHolding();
    await tab.until(`[...document.querySelectorAll('[role=status] p')].some((item) => item.textContent === ${JSON.stringify(t.waiting)})`, 'the wait for the shop');
    assert.equal(await tab.evaluate<boolean>(`Boolean(${formNamed(t.signUpTitle)})`), false, 'the form is gone');
    assert.equal(tab.requests('/api/member-pricing/sessions', 'POST'), 2);
  } finally {
    await tab.close();
  }
});

test('an expired sign-up is shown in place of the form', { skip: signUpSkip, timeout: 60_000 }, async () => {
  const t = texts(main, 'members', 'Members');
  const session = await newSignUp();
  const tab = await open(main, `/inscribe/${session}`);
  try {
    await tab.until(stateOf(t.signUpTitle), 'the sign-up form');
    await tab.hold(`*/api/member-pricing/sessions/${session}*`);
    await typeInto(tab, t.signUpTitle, 'fullName', 'Ana Example');
    await typeInto(tab, t.signUpTitle, 'email', `ana.${RUN}@example.com`);
    await clickSubmit(tab, t.signUpTitle);
    await tab.answer((await tab.held()).id, 404, { error: 'NOT_FOUND' });
    await tab.until(alertOutside(t.signUpTitle, t.expired), 'the expired sign-up');
    await tab.stopHolding();
    assert.equal(await tab.evaluate<boolean>(`Boolean(${formNamed(t.signUpTitle)})`), false, 'the form is gone');
  } finally {
    await tab.close();
  }
});
