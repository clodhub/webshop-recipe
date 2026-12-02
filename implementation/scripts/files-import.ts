// npm run files:import -- FILE: the records of an export (npm run files:export) into the running shop's store, sent in parts of
// about 4 MB (a larger record alone), so a hosting provider's limit on a request's size is kept. A part with a record that is not
// one of the shop's files, or whose size or digest does not match its bytes, is refused whole. With SHOP_URL and ADMIN_PIN
// (scripts/shop-session.ts).
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { adminSession, shopAddress } from './shop-session.ts';

const PART_BYTES = 4 * 1024 * 1024;

const [file] = process.argv.slice(2);
if (!file) {
  console.error('Usage: npm run files:import -- FILE');
  process.exit(2);
}
const shop = shopAddress();
const token = await adminSession(shop);
let part: string[] = [];
let partBytes = 0;
let firstLine = 1;
let line = 0;
let objects = 0;
let bytes = 0;

async function send(): Promise<void> {
  if (part.length === 0) return;
  const response = await fetch(`${shop}/api/files/import`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/x-ndjson' }, body: `${part.join('\n')}\n`,
  });
  const answer = (await response.json().catch(() => ({}))) as { objects?: number; bytes?: number; error?: string; refused?: Array<{ line: number; reason: string }> };
  if (!response.ok) {
    const refused = (answer.refused ?? []).map((item) => `  line ${item.line ? firstLine + item.line - 1 : `${firstLine} to ${firstLine + part.length - 1}`}: ${item.reason}`);
    console.error([`The shop at ${shop} refused lines ${firstLine} to ${firstLine + part.length - 1} of ${file}: ${response.status} ${answer.error ?? ''}`, ...refused].join('\n'));
    console.error(`files: ${objects} imported before them`);
    process.exit(1);
  }
  objects += answer.objects ?? 0;
  bytes += answer.bytes ?? 0;
  part = [];
  partBytes = 0;
}

for await (const text of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
  line++;
  if (!text.trim()) continue;
  const size = Buffer.byteLength(text) + 1;
  if (part.length > 0 && partBytes + size > PART_BYTES) await send();
  if (part.length === 0) firstLine = line;
  part.push(text);
  partBytes += size;
}
await send();
console.log(`files: ${objects} imported into ${shop} (${bytes} bytes)`);
