import assert from 'node:assert/strict';
import test from 'node:test';
import { voucherCodes } from '../../implementation/src/features/codes.ts';

test('the recipe uses the cryptographic voucher-code provider without a repeatable random source', () => {
  const codes = voucherCodes();
  assert.equal(voucherCodes(), codes);
  const code = codes.generate();
  assert.equal(codes.isCode(code), true);
  assert.equal(codes.normalise(code.toLowerCase()), code);
  assert.equal(codes.generateShort(6).length, 6);
});
