import { assert, load } from './runtime.mjs';

const icons = await load('web/index.ts');
const common = ['arrow-left', 'arrow-right', 'calendar', 'check', 'mail', 'menu', 'minus', 'plus', 'search', 'shopping-cart', 'user', 'x'];
const names = icons.iconNames();
assert.ok(Array.isArray(names));
assert.deepEqual(names, [...new Set(names)].sort());
assert.ok(names.every(name => typeof name === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)));
for (const name of common) assert.ok(names.includes(name), `missing common icon ${name}`);
names.length = 0;
assert.ok(icons.iconNames().length >= common.length);
for (const name of common) {
  const decorative = icons.renderIcon(name);
  assert.match(decorative, /^<svg /);
  assert.match(decorative, / viewBox="0 0 24 24"/);
  assert.match(decorative, / width="24" height="24"/);
  assert.match(decorative, / stroke="currentColor"/);
  assert.match(decorative, / aria-hidden="true" focusable="false"/);
  assert.doesNotMatch(decorative, /aria-label=|role=|<script|<foreignObject|onload=|href=/i);
  const labelled = icons.renderIcon(name, { size: 32, label: 'Open "items" <now> & today' });
  assert.match(labelled, / width="32" height="32"/);
  assert.match(labelled, / role="img" aria-label="Open &quot;items&quot; &lt;now&gt; &amp; today"/);
  assert.doesNotMatch(labelled, /aria-hidden=/);
  assert.match(labelled, /<\/svg>$/);
}
assert.throws(() => icons.renderIcon('clod-missing-icon-name'), icons.MissingIconError);
assert.throws(() => icons.renderIcon('__proto__'), icons.MissingIconError);
assert.throws(() => icons.renderIcon('constructor'), icons.MissingIconError);
const missing = (() => { try { icons.renderIcon('clod-missing-icon-name'); } catch (error) { return error; } })();
assert.equal(missing.icon, 'clod-missing-icon-name');
for (const size of [0, -1, 513, Infinity, NaN, '24', null]) {
  assert.throws(() => icons.renderIcon('check', { size }), RangeError);
}
for (const options of [null, [], { unknown: true }, { decorative: 'true' }, { label: '' },
  { label: ' ' }, { label: 1 }, { label: '\u0000' }, { label: '\ud800' }, { label: 'x'.repeat(257) },
  { decorative: false }, { decorative: true, label: 'Check' }]) {
  assert.throws(() => icons.renderIcon('check', options), RangeError);
}
assert.match(icons.renderIcon('check', { size: 1 }), / width="1" height="1"/);
assert.match(icons.renderIcon('check', { size: 512 }), / width="512" height="512"/);
assert.match(icons.renderIcon('check', { size: 1.5 }), / width="1.5" height="1.5"/);
assert.match(icons.renderIcon('check', { decorative: false, label: 'Check' }), / role="img"/);
console.log('icon collection class: all checks passed');
