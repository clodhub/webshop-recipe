export function unconfiguredPayments(currency: string) {
  const refuse = async () => ({ ok: false as const, code: 'NOT_CONFIGURED' as const, message: 'Online payments are not connected' });
  return { currency, createCheckout: refuse, createSheetPayment: refuse, refund: refuse, cancelPayment: refuse,
    checkout: async () => null, payment: async () => null, refundStatus: async () => null };
}
