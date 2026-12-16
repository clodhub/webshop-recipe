// The content step's rule for a live shop: no file it reads is still the recipe's example. The example content marks each
// file: a first line `<!-- placeholder: ... -->` in Markdown, a `_placeholder` field in JSON, and a `placeholder` text chunk
// in each PNG image. What counts is what the shop shows: content/shop.json, the catalogue's categories.json and item files in
// the languages it offers (and its file language, which any language without its own file shows), the pages and legal pages
// those languages show, and the images the content refers to. Example files the shop does not read never count.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const MARKDOWN_MARKER = /^[ \t]*<!--[ \t]*placeholder\b/m;
const PAGE = /^([a-z0-9-]+)\.([a-z]{2})\.md$/;
const SUFFIX = /^(.+)\.([a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*)\.md$/;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export type ShopLanguages = { languages: string[]; fileLanguage: string; defaultLanguage: string };

const hidden = (name: string) => name.startsWith('_') || name.startsWith('.');

function markdownMarked(path: string): boolean {
  return MARKDOWN_MARKER.test(readFileSync(path, 'utf8'));
}

function jsonMarked(path: string): boolean {
  try {
    const value = JSON.parse(readFileSync(path, 'utf8')) as unknown;
    return typeof value === 'object' && value !== null && !Array.isArray(value) && Object.hasOwn(value, '_placeholder');
  } catch {
    return false;
  }
}

// Whether a PNG carries the marker: a tEXt chunk whose keyword is "placeholder".
export function imageMarked(path: string): boolean {
  const data = readFileSync(path);
  if (data.length < 8 || !data.subarray(0, 8).equals(PNG_SIGNATURE)) return false;
  for (let at = 8; at + 8 <= data.length;) {
    const length = data.readUInt32BE(at);
    const type = data.toString('latin1', at + 4, at + 8);
    if (type === 'tEXt') {
      const body = data.subarray(at + 8, at + 8 + length);
      const end = body.indexOf(0);
      if (end !== -1 && body.toString('latin1', 0, end) === 'placeholder') return true;
    }
    if (type === 'IEND') break;
    at += 12 + length;
  }
  return false;
}

// The catalogue's item files the shop reads: those in an offered language, and the file language's.
function catalogueFiles(folder: string, shop: ShopLanguages): string[] {
  const out: string[] = [];
  const walk = (directory: string) => {
    for (const name of readdirSync(directory).sort()) {
      if (hidden(name)) continue;
      const path = join(directory, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith('.md')) {
        const suffix = SUFFIX.exec(name);
        const language = suffix ? suffix[2] : shop.fileLanguage;
        if (language === shop.fileLanguage || shop.languages.includes(language)) out.push(path);
      }
    }
  };
  for (const name of readdirSync(folder).sort()) {
    const path = join(folder, name);
    if (!hidden(name) && statSync(path).isDirectory()) walk(path);
  }
  return out;
}

// The pages of a folder the shop shows: each page in the offered languages, and the page the others fall back to.
function pageFiles(folder: string, shop: ShopLanguages): string[] {
  const byName = new Map<string, Map<string, string>>();
  for (const name of readdirSync(folder).sort()) {
    const match = PAGE.exec(name);
    if (!match) continue;
    const languages = byName.get(match[1]) ?? new Map<string, string>();
    languages.set(match[2], join(folder, name));
    byName.set(match[1], languages);
  }
  const out: string[] = [];
  for (const languages of byName.values()) {
    const fallback = languages.get(shop.defaultLanguage) ?? [...languages.values()][0];
    const shown = new Set(shop.languages.map((language) => languages.get(language) ?? fallback));
    out.push(...shown);
  }
  return out.sort();
}

// The content files the shop reads that still carry the example's marker, as paths below `root` (the application folder).
export function placeholderFiles(root: string, shop: ShopLanguages): string[] {
  const content = join(root, 'content');
  const found: string[] = [];
  for (const file of ['shop.json', 'catalogue/categories.json']) {
    const path = join(content, file);
    if (existsSync(path) && jsonMarked(path)) found.push(`content/${file}`);
  }
  const catalogue = join(content, 'catalogue');
  const pages = [...(existsSync(catalogue) ? catalogueFiles(catalogue, shop) : [])];
  for (const folder of ['pages', 'legal']) if (existsSync(join(content, folder))) pages.push(...pageFiles(join(content, folder), shop));
  for (const path of pages) if (markdownMarked(path)) found.push(relative(root, path).split('\\').join('/'));
  return found;
}

// The images the content refers to (addresses under the site, such as /images/example/hero.png) that are still example images.
export function placeholderImages(root: string, addresses: Array<string | null | undefined>): string[] {
  const found = new Set<string>();
  for (const address of addresses) {
    if (!address || !address.startsWith('/') || address.startsWith('//')) continue;
    const file = `public${decodeURIComponent(address.split(/[?#]/)[0])}`;
    const path = join(root, file);
    if (existsSync(path) && statSync(path).isFile() && imageMarked(path)) found.add(file);
  }
  return [...found].sort();
}

// The refusal's lines, none when nothing the shop shows is an example: the files, then what to do.
export function placeholderRule(files: string[], images: string[]): string[] {
  if (files.length === 0 && images.length === 0) return [];
  return [
    'content: the shop is live, and these files are still the recipe\'s example content:',
    ...files.map((file) => `  ${file}`),
    ...images.map((image) => `  ${image} (an example image)`),
    'Replace each with the shop\'s own or remove it, and delete its placeholder marker ("Writing the shop\'s content" in the web shop recipe\'s INSTRUCTIONS.md), then build again.',
  ];
}
