import { assert, load } from './runtime.mjs';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const m = await load('server/index.ts');
const settings = { packageId: 'org.example.classdemo', applicationName: 'Class Demo', minSdk: 26 };
const rendered = m.renderAndroid(settings);
assert.deepEqual(m.renderAndroid(settings), rendered);
assert.match(rendered['app/build.gradle.kts'], /applicationId = "org.example.classdemo"/);
assert.match(rendered['app/build.gradle.kts'], /minSdk = 26/);
assert.ok(!rendered['app/src/main/AndroidManifest.xml'].includes('android.permission.CAMERA'));
assert.match(rendered['gradle/wrapper/gradle-wrapper.properties'], /distributionSha256Sum=[a-f0-9]{64}/);
assert.throws(() => m.validateSettings({ ...settings, packageId: '../bad' }));
assert.equal(m.resolveLanguage('fr-CA', ['en', 'fr'], 'en'), 'fr');
assert.throws(() => m.writeWrapper('unused', { '../outside': 'bad' }));
assert.throws(() => m.writeWrapper('unused', {}));
const font = {
  source: 'components/theme/fonts/demo.ttf', destination: 'fonts/demo.ttf', digest: 'a'.repeat(64),
  licence: { source: 'components/theme/fonts/OFL.txt', destination: 'fonts/OFL.txt', digest: 'b'.repeat(64) },
};
const themed = m.renderAndroid(settings, { fonts: [font], applicationRoot: '../..',
  appearance: { scheme: 'light', background: '#ABCDEF', tint: '#000000', foreground: '#000000' }, namespace: 'org.example.source',
  componentFolders: ['../../components/theme/android'] });
assert.ok(themed['app/build.gradle.kts'].includes('../../components/theme/android'));
assert.match(themed['app/build.gradle.kts'], /namespace = "org.example.source"/);
assert.match(themed['app/build.gradle.kts'], /applicationId = "org.example.classdemo"/);
assert.match(themed['app/src/main/AndroidManifest.xml'], /@style\/ClodHostTheme/);
assert.match(themed['app/src/main/res/values/clod_host_theme.xml'], /Theme\.Material\.Light\.NoActionBar/);
assert.match(themed['app/src/main/res/values/clod_host_theme.xml'], /windowLightStatusBar">true/);
assert.match(themed['app/src/main/res/values/clod_host_theme.xml'], /#abcdef/);
assert.ok(themed['app/build.gradle.kts'].includes('../../../components/theme/fonts/demo.ttf'));
assert.ok(themed['app/build.gradle.kts'].includes('resolve("../..")'));
assert.ok(themed['app/build.gradle.kts'].includes(font.digest));
assert.ok(themed['app/build.gradle.kts'].includes(font.licence.digest));
assert.match(themed['app/build.gradle.kts'], /Files\.isSymbolicLink/);
for (const options of [
  { applicationRoot: '../outside' }, { fonts: null },
  { namespace: '../bad' }, { namespace: 'org.example";' },
  { componentFolders: ['../../components/../outside'] }, { componentFolders: ['sources/..'] },
  { componentFolders: ['sources//nested'] }, { componentFolders: ['sources/./nested'] },
  { componentFolders: null }, { componentFolders: 'sources' },
  { fonts: [{ ...font, source: '../demo.ttf' }] },
  { fonts: [{ ...font, destination: 'fonts/demo.woff2' }] },
  { fonts: [{ ...font, digest: 'a'.repeat(63) }] },
  { fonts: [{ ...font, licence: {} }] }, { fonts: [font, font] },
  { appearance: { scheme: 'system', background: '#ffffff' } },
  { appearance: { scheme: 'light', background: '#ffffff80' } },
]) assert.throws(() => m.renderAndroid(settings, options));
const directory = mkdtempSync(join(tmpdir(), 'android-class-'));
try {
  m.writeWrapper(directory);
  assert.match(readFileSync(join(directory, 'app/gradle.lockfile'), 'utf8'), /androidx\.compose/);
  assert.match(readFileSync(join(directory, 'gradle/verification-metadata.xml'), 'utf8'), /<sha256 value="[a-f0-9]{64}"/);
  const wrapper = readFileSync(join(directory, 'gradle/wrapper/gradle-wrapper.jar'));
  assert.equal(wrapper.subarray(0, 2).toString(), 'PK');
  const paths = ['buildscript-gradle.lockfile', 'app/buildscript-gradle.lockfile', 'app/gradle.lockfile', 'gradle/verification-metadata.xml'];
  const files = Object.fromEntries(paths.map(path => [path, readFileSync(join(directory, path), 'utf8')]));
  const missing = { ...files };
  delete missing['buildscript-gradle.lockfile'];
  const malformed = { ...files, 'app/gradle.lockfile': 'not a lock line' };
  const mismatch = { ...files, 'app/gradle.lockfile': files['app/gradle.lockfile'] + '\norg.example:missing:1.0.0=debugCompileClasspath\n' };
  const checksum = { ...files, 'gradle/verification-metadata.xml': files['gradle/verification-metadata.xml'].replace(/<sha256 value="[a-f0-9]{64}"/, '<sha256 value="bad"') };
  const empty = { ...files, 'app/gradle.lockfile': '' };
  const extra = { ...files, '../outside': 'bad' };
  const malformedXml = { ...files, 'gradle/verification-metadata.xml': files['gradle/verification-metadata.xml'].replace('</components>', '') };
  const duplicate = { ...files, 'buildscript-gradle.lockfile': files['buildscript-gradle.lockfile'] + '\nempty=classpath\nempty=classpath\n' };
  for (const [index, invalid] of [missing, malformed, mismatch, checksum, empty, extra, malformedXml, duplicate].entries()) {
    const output = join(directory, 'invalid-' + index);
    assert.throws(() => m.writeWrapper(output, invalid));
    assert.equal(existsSync(output), false);
  }
} finally {
  rmSync(directory, { recursive: true, force: true });
}
