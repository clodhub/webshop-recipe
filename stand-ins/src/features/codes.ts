// Stand-in for voucher codes when the shop sells no gift cards or promotions and has no member prices: nothing asks for one.
export function voucherCodes(): never {
  throw new Error('This shop issues no codes');
}
