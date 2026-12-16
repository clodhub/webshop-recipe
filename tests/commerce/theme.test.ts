import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { shopTheme } from '../../implementation/src/features/theme-values.ts';
import { androidThemeAssets, writeThemeAssets } from '../../implementation/scripts/theme-assets.ts';
import { fontCss } from '../../implementation/src/features/fonts.ts';
import { themeCss, themeVariables } from '../../implementation/src/features/theme.ts';
import { cssVariables } from '../../../../components/site-theme/implementation/web/index.ts';

const root = new URL('../../../../', import.meta.url);
for (const name of ['noir', 'ivory', 'sage']) {
  test(`${name}: general values supply shop colours, scale and font delivery`, async () => {
    const module = await import(new URL(`components/theme-${name}/implementation/web/index.ts`, root).href);
    const tokens = module.tokens();
    const theme = shopTheme(tokens);
    assert.equal(theme.colour.accent, tokens.colour.action.primary);
    assert.equal(theme.colour.background, tokens.colour.surface.base);
    assert.deepEqual(theme.scale.h1, tokens.type.title);
    assert.equal(theme.radius.md, tokens.radius.control);
    assert.equal(cssVariables(module.cssVariables(tokens))['--colour-accent'], tokens.colour.action.primary);
    const target = mkdtempSync(join(tmpdir(), 'opencode/shop-theme-'));
    try {
      for (const platform of ['web', 'apple', 'android']) {
        const declared = module.fontFiles(tokens, platform);
        const assets = platform === 'android' ? androidThemeAssets(declared) : declared;
        assert.ok(assets.length > 0);
        const output = join(target, platform);
        const installed = assets.map((asset) => ({
          ...asset, source: asset.source.replace(`components/theme-${name}/`, `components/theme-${name}/implementation/`),
          licence: { ...asset.licence, source: asset.licence.source.replace(`components/theme-${name}/`, `components/theme-${name}/implementation/`) },
        }));
        writeThemeAssets(fileURLToPath(root), output, installed);
        for (const asset of assets) {
          for (const file of [asset, asset.licence]) {
            const bytes = readFileSync(join(output, file.destination));
            assert.equal(createHash('sha256').update(bytes).digest('hex'), file.digest);
          }
          if (platform === 'web') assert.ok(module.fontFaceRules(tokens, '/').includes(`/${asset.destination}`));
        }
      }
    } finally { rmSync(target, { recursive: true, force: true }); }
  });
}

test('the installed general provider supplies both web styles and font rules', () => {
  assert.ok(themeCss.includes('--colour-accent:'));
  assert.ok(themeVariables['--colour-action-primary']);
  assert.ok(fontCss.includes('@font-face'));
  assert.ok(fontCss.includes('/theme-fonts/'));
});

test('font copying rejects changed content, conflicting targets and unsafe paths', () => {
  const root = mkdtempSync(join(tmpdir(), 'opencode/shop-font-'));
  try {
    mkdirSync(join(root, 'components'), { recursive: true });
    writeFileSync(join(root, 'components/font.ttf'), 'font');
    writeFileSync(join(root, 'components/licence.txt'), 'licence');
    const hash = (text: string) => createHash('sha256').update(text).digest('hex');
    const asset = { source: 'components/font.ttf', destination: 'fonts/font.ttf', digest: hash('font'),
      licence: { source: 'components/licence.txt', destination: 'fonts/licence.txt', digest: hash('licence') } };
    const out = join(root, 'public');
    assert.throws(() => writeThemeAssets(root, out, [{ ...asset, digest: hash('changed') }]), /differs/);
    assert.throws(() => writeThemeAssets(root, out, [{ ...asset, destination: '../outside.ttf' }]), /Invalid/);
    assert.throws(() => writeThemeAssets(root, out, [{ ...asset, source: '../outside.ttf' }]), /Invalid/);
    assert.throws(() => writeThemeAssets(root, out, [{ ...asset, licence: { ...asset.licence, destination: asset.destination } }]), /Conflicting/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
