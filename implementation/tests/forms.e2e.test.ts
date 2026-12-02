// The forms slot end to end: the staff desk's gift card lookup (src/app/[locale]/admin/gift-cards/desk.tsx), a form of the
// installed provider (radix-forms or base-forms), in Chrome without a window (tests/chrome.ts), against a running shop:
//   SHOP_URL=http://localhost:3102 ADMIN_PIN=... STAFF_PIN=... [CHROME=...] node --test tests/forms.e2e.test.ts
// In each of the shop's languages the form's name, label, description, button and messages are the shop's texts, and an empty
// code or one of the wrong form is refused in the form, with no lookup. A card the admin gives is found by its code typed in
// lower case with spaces; an unknown code is not found; Enter submits; a submission made while a lookup runs is ignored, and the
// page says a lookup is running. Giving a card emails it, so that test is skipped on a live shop. Without SHOP_URL, the PINs or
// Chrome (CHROME, or its usual places) the file is skipped.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { Chrome, chromeProgram, Tab } from './chrome.ts';
import { languages, prefix, serviceWith } from './e2e-shop.ts';

const SHOP = process.env.SHOP_URL?.replace(/\/+$/, '') ?? '';
const ADMIN_PIN = process.env.ADMIN_PIN;
const STAFF_PIN = process.env.STAFF_PIN;
const PROGRAM = chromeProgram();
const RUN = Date.now().toString(36);
const site = SHOP ? await languages(SHOP, '') : null;
const deskStatus = SHOP ? (await fetch(`${SHOP}/admin/gift-cards`).then(async (response) => (await response.arrayBuffer(), response.status))) : 0;
const skip = !SHOP ? 'SHOP_URL is not set'
  : !ADMIN_PIN || !STAFF_PIN ? 'ADMIN_PIN and STAFF_PIN are not set'
  : !PROGRAM ? 'Chrome was not found: set CHROME to its program'
  : deskStatus === 404 ? 'the shop has no gift card desk' : false;
const isLive = SHOP ? ((await (await fetch(`${SHOP}/api/v1/shop`)).json()) as { live?: boolean }).live === true : false;
const onLive = 'the shop is live: giving a card emails it, as only a simulated shop may';
const main = site?.main ?? 'en';
const CONSENT = encodeURIComponent(JSON.stringify({ essential: true, analytics: false, marketing: false }));
const UNKNOWN = 'ZZZZ-ZZZZ-ZZZZ';
const LOOKUP = '/api/gift-cards/lookup';

type Texts = {
  lookUpForm: string; codeLabel: string; codeDescription: string; codeFormat: string; lookUp: string; lookingUp: string;
  statuses: Record<string, string>; errors: Record<string, string>;
};
type Field = { label: string | null; description: string | null; error: string | null; invalid: boolean; focused: boolean; button: string | null };

const texts = (language: string): Texts => JSON.parse(readFileSync(new URL(`../messages/${language}/gifts.json`, import.meta.url), 'utf8')).GiftCardDesk;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The lookup form in the page, found by its name, as an expression.
const form = (t: Texts) => `[...document.querySelectorAll('form')].find((item) => item.getAttribute('aria-label') === ${JSON.stringify(t.lookUpForm)})`;

// What the form shows: its control's label, description and error (each connected to the control), and its button.
const field = (t: Texts) => `(() => {
  const found = ${form(t)};
  const control = found?.querySelector('input');
  if (!control) return null;
  const described = (control.getAttribute('aria-describedby') || '').split(/\\s+/).filter(Boolean).map((id) => document.getElementById(id)).filter(Boolean);
  return {
    label: control.labels.length === 1 ? control.labels[0].textContent : null,
    description: described.find((item) => item.getAttribute('role') !== 'alert')?.textContent ?? null,
    error: described.find((item) => item.getAttribute('role') === 'alert')?.textContent ?? null,
    invalid: control.getAttribute('aria-invalid') === 'true',
    focused: document.activeElement === control,
    button: found.querySelector('button[type=submit]')?.textContent ?? null,
  };
})()`;
const alerted = (text: string) => `[...document.querySelectorAll('[role=alert]')].some((item) => item.textContent === ${JSON.stringify(text)})`;

let chrome: Chrome | null = null;
before(() => {
  if (!skip) chrome = new Chrome(PROGRAM as string);
});
after(async () => {
  await chrome?.close();
});

// The desk in a language, signed in with the staff PIN, once its form is shown.
async function openDesk(language: string): Promise<{ tab: Tab; t: Texts }> {
  const tab = await Tab.open(chrome as Chrome, SHOP, [{ name: 'shop_cookie_consent', value: CONSENT }, { name: 'NEXT_LOCALE', value: language }]);
  assert.equal(await tab.go('/api/health'), 200);
  const login = JSON.stringify(JSON.stringify({ role: 'staff', pin: STAFF_PIN }));
  const signedIn = await tab.evaluate<number>(`fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ${login} }).then((response) => response.status)`);
  assert.equal(signedIn, 200, 'the staff PIN signs in');
  const t = texts(language);
  assert.equal(await tab.go(`${prefix(language, main)}/admin/gift-cards`), 200);
  await tab.until(field(t), `the lookup form in ${language}`);
  return { tab, t };
}

// Types a code into the field in place of what it holds.
async function typeCode(tab: Tab, t: Texts, code: string): Promise<void> {
  await tab.evaluate(`(() => { const control = ${form(t)}.querySelector('input'); control.focus(); control.select(); })()`);
  await tab.type(code);
}

const submitByButton = (tab: Tab, t: Texts) => tab.evaluate(`${form(t)}.querySelector('button[type=submit]').click()`);

test("the lookup form is in each of the shop's languages, and refuses an empty code or one of the wrong form without a lookup", { skip, timeout: 180_000 }, async () => {
  for (const language of site?.offered ?? []) {
    const { tab, t } = await openDesk(language);
    try {
      const shown = await tab.evaluate<Field>(field(t));
      assert.equal(shown.label, t.codeLabel, `${language}: the field's label`);
      assert.equal(shown.button, t.lookUp, `${language}: the button`);
      const [before, after] = t.codeDescription.split('{example}');
      const described = new RegExp(`^${escape(before)}(X+(?:-X+)*)${escape(after)}$`).exec(shown.description ?? '');
      assert.ok(described, `${language}: the description "${shown.description}" is the shop's "${t.codeDescription}" with the code's form`);
      const example = described[1];
      assert.equal(shown.error, null);

      await submitByButton(tab, t);
      await tab.until(`${field(t)}?.error`, `${language}: the empty code's error`);
      const empty = await tab.evaluate<Field>(field(t));
      assert.deepEqual([empty.error, empty.invalid, empty.focused], [t.errors.MISSING_CODE, true, true], `${language}: an empty code`);

      for (const wrong of ['ABCD-EFGH', 'ABCD-EFGH-IJK0']) {
        await typeCode(tab, t, wrong);
        await submitByButton(tab, t);
        await tab.until(`${field(t)}?.error === ${JSON.stringify(t.codeFormat.replace('{example}', example))}`, `${language}: ${wrong} refused`);
      }
      assert.equal(tab.requests(LOOKUP), 0, `${language}: no lookup was sent for a code the form refused`);
    } finally {
      await tab.close();
    }
  }
});

test('a card the admin gives is found by its code typed in lower case with spaces', { skip: skip || (isLive ? onLive : false), timeout: 60_000 }, async (context) => {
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
    await typeCode(tab, t, code.toLowerCase().replaceAll('-', ' '));
    await submitByButton(tab, t);
    await tab.until(`[...document.querySelectorAll('dd')].some((item) => item.textContent === ${JSON.stringify(code)})`, 'the card');
    const shown = await tab.evaluate<string[]>(`[...document.querySelectorAll('dd')].map((item) => item.textContent)`);
    assert.ok(shown.includes(t.statuses.issued), `the card is ${t.statuses.issued}: ${shown.join(' | ')}`);
    assert.equal(tab.requests(LOOKUP), 1);
  } finally {
    await tab.close();
  }
});

test('an unknown code is not found', { skip, timeout: 60_000 }, async () => {
  const { tab, t } = await openDesk(main);
  try {
    await typeCode(tab, t, UNKNOWN.toLowerCase());
    await submitByButton(tab, t);
    await tab.until(alerted(t.errors.NOT_FOUND), 'not found');
    assert.equal(tab.requests(LOOKUP), 1);
    assert.equal((await tab.evaluate<Field>(field(t))).error, null, 'a code of the right form has no error in the form');
  } finally {
    await tab.close();
  }
});

test('Enter in the field submits the form: a code of the wrong form is refused, and one of the right form is looked up', { skip, timeout: 60_000 }, async () => {
  const { tab, t } = await openDesk(main);
  try {
    await typeCode(tab, t, 'ABCD');
    await tab.pressEnter();
    await tab.until(`${field(t)}?.invalid`, 'the refusal after Enter');
    assert.equal(tab.requests(LOOKUP), 0);
    await typeCode(tab, t, UNKNOWN);
    await tab.pressEnter();
    await tab.until(alerted(t.errors.NOT_FOUND), 'not found after Enter');
    assert.equal(tab.requests(LOOKUP), 1);
  } finally {
    await tab.close();
  }
});

test('a submission made while a lookup runs is ignored, and the page says a lookup is running', { skip, timeout: 60_000 }, async () => {
  const { tab, t } = await openDesk(main);
  try {
    await typeCode(tab, t, UNKNOWN);
    await tab.evaluate(`(() => {
      window.shownStatuses = [];
      new MutationObserver(() => {
        for (const item of document.querySelectorAll('[role=status]')) if (item.textContent) window.shownStatuses.push(item.textContent);
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
      const found = ${form(t)};
      found.requestSubmit();
      found.requestSubmit();
    })()`);
    await tab.until(alerted(t.errors.NOT_FOUND), 'not found');
    assert.equal(tab.requests(LOOKUP), 1, 'two submissions made one lookup');
    assert.ok((await tab.evaluate<string[]>('window.shownStatuses')).includes(t.lookingUp), `the page said "${t.lookingUp}"`);
    await tab.until(`![...document.querySelectorAll('[role=status]')].some((item) => item.textContent === ${JSON.stringify(t.lookingUp)})`, 'the lookup ended');
    await submitByButton(tab, t);
    const deadline = Date.now() + 10_000;
    while (tab.requests(LOOKUP) < 2 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(tab.requests(LOOKUP), 2, 'once the lookup has ended, the next submission looks up again');
  } finally {
    await tab.close();
  }
});
