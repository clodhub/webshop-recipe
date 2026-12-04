// Copies the installed look's web fonts and their licences (fontFiles(tokens(), "web")) from the application root to public/, at
// each entry's destination (public/theme-fonts/<folder>/<file>), after checking its SHA-256 as web-host does; the layout's
// @font-face rules (fontFaceRules(tokens(), "/")) name those addresses. Files of another look left in public/theme-fonts/ go.
// Run by `npm run content`, before every build.
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fontFiles, tokens } from '../components/theme/web/index.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, 'public');
const assets = fontFiles(tokens(), 'web');
rmSync(join(target, 'theme-fonts'), { recursive: true, force: true });
let files = 0;
for (const asset of assets) {
  for (const entry of [asset, asset.licence]) {
    if (!/^theme-fonts\/[A-Za-z0-9._/-]+$/.test(entry.destination) || entry.destination.includes('..')) throw new Error(`theme fonts: not a destination below theme-fonts/: ${entry.destination}`);
    const bytes = readFileSync(join(root, entry.source));
    if (createHash('sha256').update(bytes).digest('hex') !== entry.digest) throw new Error(`theme fonts: ${entry.source} is not the file its record names`);
    mkdirSync(dirname(join(target, entry.destination)), { recursive: true });
    copyFileSync(join(root, entry.source), join(target, entry.destination));
    files++;
  }
}
console.log(`theme fonts: ${assets.length} font files and their licences copied to public/theme-fonts/ (${files} copies)`);
