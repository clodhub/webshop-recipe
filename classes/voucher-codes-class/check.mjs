import { assert, load } from "./runtime.mjs";

const module = await load("server/index.ts");
const codes = module.createVoucherCodes();
const pattern = /^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){2}$/u;
assert.deepEqual(codes.settings, { groups: 3, groupLength: 4, alphabet: "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" });
const generated = new Set(Array.from({ length: 400 }, () => codes.generate()));
assert.equal(generated.size, 400);
for (const value of generated) assert.match(value, pattern);
assert.match(codes.generateShort(6), /^[A-HJ-NP-Z2-9]{6}$/u);
for (const length of [0, 65, 1.5]) assert.throws(() => codes.generateShort(length), RangeError);
for (const options of [{ source: { int: () => 0 } }, { seed: "repeat" }, null, []]) {
  assert.throws(() => module.createVoucherCodes(options), TypeError);
}
assert.throws(() => module.createVoucherCodes({ groups: 1, groupLength: 4 }), RangeError);
assert.equal(codes.normalise(" abcd efgh jkmn "), "ABCD-EFGH-JKMN");
assert.equal(codes.normalise("abcdefghjkmn"), "ABCD-EFGH-JKMN");
assert.equal(codes.normalise("ABCD-EFGH-JKM0"), null);
assert.equal(codes.normalise(null), null);
const custom = module.createVoucherCodes({ groups: 4, groupLength: 3, alphabet: "ACDEFGHJKLMNPQRTUVWXY34679" });
assert.match(custom.generate(), /^[ACDEFGHJKLMNPQRTUVWXY34679]{3}(-[ACDEFGHJKLMNPQRTUVWXY34679]{3}){3}$/u);
const collision = new Error("duplicate key");
let calls = 0;
const result = await codes.withRetry(async value => { if (++calls < 3) throw collision; return value; }, error => error === collision);
assert.equal(calls, 3);
assert.match(result, pattern);
calls = 0;
await assert.rejects(codes.withRetry(async () => { calls++; throw collision; }, error => error === collision, 4), error => error === collision);
assert.equal(calls, 4);
const unavailable = new Error("unavailable");
calls = 0;
await assert.rejects(codes.withRetry(async () => { calls++; throw unavailable; }, error => error === collision), error => error === unavailable);
assert.equal(calls, 1);
console.log("Voucher codes: shape, cryptographic-only configuration, parsing and collision handling passed");
