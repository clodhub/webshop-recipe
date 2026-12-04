// npm run files:import -- FILE: the records of an export (npm run files:export) into the running shop's store (SHOP_URL and
// ADMIN_PIN, scripts/shop-session.ts), in parts as large as the shop takes, which it says first: on Netlify and Vercel at most
// 4 MB, below their request limit, so an export with a larger record is refused before anything is imported.
// npm run files:import -- --direct FILE, in the shop's folder: straight into its store, with no host in between: data/files/ on the
// owner's machine, or the bucket of a live shop on Netlify or Vercel, with the bucket's S3_ variables set here as the host has them.
// Either way a part with a record that is not one of the shop's files, or whose size or digest does not match its bytes, is
// refused whole.
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { adminSession, shopAddress } from './shop-session.ts';

const PART_BYTES = 4 * 1024 * 1024;
const DIRECT_PART_BYTES = 32 * 1024 * 1024;
const VARIABLES = 'S3_BUCKET, S3_ENDPOINT, S3_REGION, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY';

const given = process.argv.slice(2);
const direct = given.includes('--direct');
const [file, ...extra] = given.filter((item) => item !== '--direct');
if (!file || extra.length) {
  console.error('Usage: npm run files:import -- [--direct] FILE');
  process.exit(2);
}

type Line = { line: number; text: string; bytes: number };
type Refusal = { error?: string; refused?: Array<{ line: number; reason: string }> };

async function* lines(): AsyncGenerator<Line> {
  let line = 0;
  for await (const text of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
    line++;
    if (text.trim()) yield { line, text, bytes: Buffer.byteLength(text) + 1 };
  }
}

// The export's records in parts of at most `limit` bytes, a larger record alone.
async function* parts(limit: number): AsyncGenerator<Line[]> {
  let part: Line[] = [];
  let size = 0;
  for await (const item of lines()) {
    if (part.length > 0 && size + item.bytes > limit) {
      yield part;
      part = [];
      size = 0;
    }
    part.push(item);
    size += item.bytes;
  }
  if (part.length > 0) yield part;
}

let objects = 0;
let bytes = 0;

function refusedPart(where: string, part: Line[], answer: Refusal): never {
  const span = `${part[0].line} to ${part[part.length - 1].line}`;
  const reasons = (answer.refused ?? []).map((item) => `  line ${item.line ? part[item.line - 1]?.line ?? span : span}: ${item.reason}`);
  console.error([`${where} refused lines ${span} of ${file}${answer.error ? `: ${answer.error}` : ''}`, ...reasons].join('\n'));
  console.error(`files: ${objects} imported before them`);
  process.exit(1);
}

const megabytes = (count: number) => `${(count / (1024 * 1024)).toFixed(1)} MB`;
const keyOf = (text: string) => /"key"\s*:\s*"([^"]+)"/.exec(text)?.[1] ?? 'a record';

if (direct) {
  const files = await import('../src/features/files.ts');
  if (files.filesSimulated) {
    console.error('This shop is simulated: its files are kept in the memory of its running server, so import them through it, with SHOP_URL and ADMIN_PIN and without --direct.');
    process.exit(1);
  }
  const problem = files.storageProblem();
  if (problem) {
    console.error(`This shop cannot reach its store from here (${problem}). For the bucket of a shop on Netlify or Vercel, set ${VARIABLES} here as the host has them.`);
    process.exit(1);
  }
  for await (const part of parts(DIRECT_PART_BYTES)) {
    const records: unknown[] = [];
    for (const [index, item] of part.entries()) {
      try {
        records.push(JSON.parse(item.text));
      } catch {
        refusedPart('The store', part, { error: 'REFUSED', refused: [{ line: index + 1, reason: 'not JSON' }] });
      }
    }
    const result = await files.importFiles(records);
    if (!result.ok) refusedPart('The store', part, result.code === 'REFUSED' ? { error: 'REFUSED', refused: result.refused } : { error: result.code });
    objects += result.objects;
    bytes += result.bytes;
  }
  console.log(`files: ${objects} imported into the shop's store (${bytes} bytes)`);
} else {
  const shop = shopAddress();
  const token = await adminSession(shop);
  const asked = await fetch(`${shop}/api/files/import`, { headers: { authorization: `Bearer ${token}` } });
  const limits = (await asked.json().catch(() => ({}))) as { hosted?: boolean; maximumRequestBytes?: number };
  if (!asked.ok || typeof limits.maximumRequestBytes !== 'number') {
    console.error(`The shop at ${shop} did not say how large an import request may be: ${asked.status}`);
    process.exit(1);
  }
  const limit = limits.maximumRequestBytes;
  const tooLarge: Line[] = [];
  for await (const item of lines()) if (item.bytes > limit) tooLarge.push(item);
  if (tooLarge.length > 0) {
    console.error([
      limits.hosted
        ? `The shop at ${shop} runs on Netlify or Vercel, which refuse a request above about 4.5 MB, so it takes an import request of at most ${megabytes(limit)}.`
        : `The shop at ${shop} takes an import request of at most ${megabytes(limit)}.`,
      `These records of ${file} are larger, and nothing was imported:`,
      ...tooLarge.map((item) => `  line ${item.line}: ${keyOf(item.text)}, ${megabytes(item.bytes)}`),
      `Import the export into the shop's store directly instead: in the shop's folder on your machine, with ${VARIABLES} set as the host has them, run`,
      `  npm run files:import -- --direct ${file}`,
    ].join('\n'));
    process.exit(1);
  }
  for await (const part of parts(Math.min(PART_BYTES, limit))) {
    const response = await fetch(`${shop}/api/files/import`, {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/x-ndjson' }, body: `${part.map((item) => item.text).join('\n')}\n`,
    });
    const answer = (await response.json().catch(() => ({}))) as Refusal & { objects?: number; bytes?: number };
    if (!response.ok) refusedPart(`The shop at ${shop} (${response.status})`, part, answer);
    objects += answer.objects ?? 0;
    bytes += answer.bytes ?? 0;
  }
  console.log(`files: ${objects} imported into ${shop} (${bytes} bytes)`);
}
