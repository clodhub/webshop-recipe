import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve, sep } from 'node:path';

type Asset = { source: string; destination: string; digest: string;
  licence: { source: string; destination: string; digest: string } };

export const androidFontResource = (file: string): string => file.replace(/\.[A-Za-z0-9]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '_');

export function androidThemeAssets(assets: Asset[]): Asset[] {
  return assets.map((asset) => ({
    ...asset, destination: `app/src/main/res/font/${androidFontResource(asset.destination)}${asset.destination.slice(asset.destination.lastIndexOf('.'))}`,
    licence: { ...asset.licence, destination: `app/src/main/assets/licences/${asset.licence.destination}` },
  }));
}

function beneath(root: string, relative: string): string {
  const result = resolve(root, relative);
  if (isAbsolute(relative) || !result.startsWith(resolve(root) + sep)) throw new Error('Invalid font asset path');
  return result;
}

export function writeThemeAssets(root: string, output: string, assets: Asset[]): void {
  const files = new Map<string, { bytes: Buffer; digest: string }>();
  for (const asset of assets.flatMap((asset) => [asset, asset.licence])) {
    const bytes = readFileSync(beneath(root, asset.source));
    if (createHash('sha256').update(bytes).digest('hex') !== asset.digest) throw new Error(`Font asset differs: ${asset.source}`);
    const destination = beneath(output, asset.destination);
    if (files.has(destination) && files.get(destination)!.digest !== asset.digest) throw new Error('Conflicting font assets');
    files.set(destination, { bytes, digest: asset.digest });
  }
  for (const [destination, { bytes }] of files) {
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, bytes);
  }
}
