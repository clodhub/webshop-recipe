// npm run files:export -- FILE: every file the running shop keeps, as the object storage class exports it (one JSON record a line,
// the bytes in base64), into FILE, which must not exist yet. With SHOP_URL and ADMIN_PIN (scripts/shop-session.ts).
import { createWriteStream, existsSync } from 'node:fs';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebStream } from 'node:stream/web';
import { adminSession, shopAddress } from './shop-session.ts';

const [file] = process.argv.slice(2);
if (!file) {
  console.error('Usage: npm run files:export -- FILE');
  process.exit(2);
}
if (existsSync(file)) {
  console.error(`${file} exists: give the export a new file.`);
  process.exit(2);
}
const shop = shopAddress();
const response = await fetch(`${shop}/api/files/export`, { headers: { authorization: `Bearer ${await adminSession(shop)}` } });
if (!response.ok || !response.body) {
  console.error(`The shop at ${shop} refused the export: ${response.status} ${await response.text()}`);
  process.exit(1);
}
let records = 0;
let last = 0x0a;
const counted = new Transform({
  transform(chunk: Buffer, _encoding, done) {
    for (const byte of chunk) if (byte === 0x0a) records++;
    if (chunk.length) last = chunk[chunk.length - 1];
    done(null, chunk);
  },
});
await pipeline(Readable.fromWeb(response.body as unknown as WebStream<Uint8Array>), counted, createWriteStream(file, { flags: 'wx' }));
if (last !== 0x0a) {
  console.error(`The export from ${shop} ended in the middle of a record: ${file} is incomplete.`);
  process.exit(1);
}
console.log(`files: ${records} exported from ${shop} to ${file}`);
