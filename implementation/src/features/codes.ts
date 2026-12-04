// Voucher, gift card and member codes (voucher-codes) drawn from the secure random source (fair-shuffle).
import { createSource } from '../../components/fair-shuffle/server/index.ts';
import { createVoucherCodes, installedSettings } from '../../components/voucher-codes/server/index.ts';

type VoucherCodes = ReturnType<typeof createVoucherCodes>;
const KEY = Symbol.for('shop.codes');

export function voucherCodes(): VoucherCodes {
  const host = globalThis as unknown as Record<symbol, VoucherCodes | undefined>;
  return (host[KEY] ??= createVoucherCodes({ source: createSource({ source: 'secure' }), ...installedSettings() }));
}
