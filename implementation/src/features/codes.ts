// Cryptographically generated voucher, gift-card and pricing-benefit codes.
import { createVoucherCodes, installedSettings } from '../../components/voucher-codes/server/index.ts';

type VoucherCodes = ReturnType<typeof createVoucherCodes>;
const KEY = Symbol.for('shop.codes');

export function voucherCodes(): VoucherCodes {
  const host = globalThis as unknown as Record<symbol, VoucherCodes | undefined>;
  return (host[KEY] ??= createVoucherCodes(installedSettings()));
}
