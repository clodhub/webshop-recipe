import { assert, load } from './runtime.mjs';
const m = await load('server/index.ts');
assert.deepEqual(m.parseTargets('web ios android macos windows tvos'), ['iphone', 'ipad', 'mac', 'tv']);
assert.deepEqual(m.parseTargets('web'), []);
assert.throws(() => m.parseTargets('ios ios'));
assert.throws(() => m.parseTargets('watch'));
const settings = { bundleIdentifier: 'org.example.classdemo', displayName: 'Class Demo', scheme: 'Demo', targets: 'ios' };
const rendered = m.renderApple(settings);
assert.deepEqual(m.renderApple(settings), rendered);
assert.match(rendered.files['project.yml'], /supportedDestinations: \[iOS\]/);
assert.ok(!Object.keys(rendered.files).some(path => path.includes('TV')));
assert.deepEqual(m.renderApple({ ...settings, targets: 'web' }).files, {});
assert.throws(() => m.validateSettings({ ...settings, bundleIdentifier: 'Bad' }));
const font = {
  source: 'components/theme/fonts/demo.ttf', destination: 'fonts/demo.ttf', digest: 'a'.repeat(64),
  licence: { source: 'components/theme/fonts/OFL.txt', destination: 'fonts/OFL.txt', digest: 'b'.repeat(64) },
};
const themed = m.renderApple({ ...settings, targets: 'ios tvos macos' }, { fonts: [font], applicationRoot: '../..',
  componentSources: ['../../components/theme/apple/Sources'] });
assert.ok(themed.files['project.yml'].includes('../../components/theme/apple/Sources'));
assert.ok(themed.files['project.yml'].includes('../../components/apple-host/apple/Sources'));
assert.ok(themed.files['project.yml'].includes('$PROJECT_DIR/../..'));
assert.match(themed.files['project.yml'], /Verify and copy theme fonts/);
for (const path of ['Demo/Info.plist', 'DemoTV/Info.plist']) {
  assert.match(themed.files[path], /<key>UIAppFonts<\/key>/);
  assert.match(themed.files[path], /clod-theme-assets\/fonts\/demo\.ttf/);
  assert.doesNotMatch(themed.files[path], /clod-theme-assets\/fonts\/OFL\.txt/);
}
assert.deepEqual(JSON.parse(themed.files['theme-fonts.json']), [
  { source: font.source, destination: font.destination, digest: font.digest, licence: false },
  { ...font.licence, licence: true },
]);
assert.match(themed.files['sync-theme-fonts.py'], /Font source digest differs/);
for (const scheme of ['dark', 'light']) {
  const files = m.renderApple({ ...settings, targets: 'ios tvos macos' },
    { appearance: { scheme, background: '#Fa102b', tint: '#ffffff', foreground: '#000000' } }).files;
  for (const path of ['Demo/Info.plist', 'DemoTV/Info.plist']) {
    assert.match(files[path], new RegExp(`<key>UIUserInterfaceStyle</key>\\s*<string>${scheme === 'dark' ? 'Dark' : 'Light'}</string>`));
    assert.match(files[path], /<key>UIColorName<\/key>\s*<string>ClodHostBackground<\/string>/);
  }
  assert.equal(files['project.yml'].match(/- ClodHostAppearance.xcassets/g)?.length, 2);
  const asset = JSON.parse(files['ClodHostAppearance.xcassets/ClodHostBackground.colorset/Contents.json']);
  assert.deepEqual(asset.colors[0].color, { 'color-space': 'srgb',
    components: { red: '0xFA', green: '0x10', blue: '0x2B', alpha: '1.000' } });
}
for (const options of [
  { appearance: null }, { appearance: {} }, { appearance: { scheme: 'system', background: '#ffffff' } },
  { appearance: { scheme: 'light', background: '#ffffffff' } },
  { applicationRoot: '../outside' }, { fonts: null }, { fonts: [font, font] },
  { componentSources: ['../../components/../outside'] }, { componentSources: ['sources/..'] },
  { componentSources: ['sources//nested'] }, { componentSources: ['sources/./nested'] },
  { componentSources: null }, { componentSources: 'sources' },
  { fonts: [{ ...font, source: '../demo.ttf' }] },
  { fonts: [{ ...font, destination: 'fonts/demo.woff2' }] },
  { fonts: [{ ...font, digest: 'a'.repeat(63) }] },
  { fonts: [{ ...font, licence: {} }] },
]) assert.throws(() => m.renderApple(settings, options));
