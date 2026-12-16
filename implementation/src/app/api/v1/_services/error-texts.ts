// The text (messages/<language>/*.json, as namespace.key) that explains each refusal code of each shop API operation. The
// shop API's own texts are in messages/<language>/api.json; the rest are the website's texts for the same refusal.
const RESERVE = Object.fromEntries(
  ['MISSING_FIELDS', 'INVALID_EMAIL', 'TOO_LONG', 'INVALID_FORMAT', 'TOO_SOON', 'CLOSED_DAY', 'OUTSIDE_HOURS', 'INVALID_DURATION', 'HOME_VISIT_INELIGIBLE',
    'HOME_VISIT_TOO_SHORT', 'OUTSIDE_AREA', 'MEMBER_CODE_INVALID', 'GIFT_CARD_INVALID', 'GIFT_CARD_IN_USE', 'GIFT_CARD_NOT_APPLICABLE', 'UNKNOWN_ITEM',
    'SLOT_TAKEN', 'CHECKOUT_FAILED', 'FAILED'].map((code) => [code, `Reserve.errors.${code}`]),
);
const BOOKING_OFF = { NOT_OFFERED: 'Reserve.errors.NOT_FOUND', FAILED: 'Reserve.errors.FAILED' };
const GIFTS = Object.fromEntries(
  ['MISSING_FIELDS', 'INVALID_EMAIL', 'INVALID_AMOUNT', 'MISSING_ITEM', 'UNKNOWN_OPTION', 'TOO_LONG', 'NOT_COVERED', 'EMAIL_NOT_VERIFIED', 'NOT_OFFERED',
    'NOT_FOUND', 'INACTIVE', 'CHECKOUT_FAILED', 'FAILED'].map((code) => [code, `GiftCards.errors.${code}`]),
);
const DESK = { UNAUTHORIZED: 'GiftCardDesk.errors.UNAUTHORIZED', NOT_FOUND: 'GiftCardDesk.errors.NOT_FOUND', NOT_OFFERED: 'GiftCards.errors.NOT_OFFERED' };
const BOOKING_SECRET = { MISSING_TOKEN: 'Api.missingToken', NOT_FOUND: 'ReservationCancel.notFound' };

// Codes every operation may share.
export const COMMON_TEXTS: Record<string, string> = {
  FAILED: 'GiftCards.errors.FAILED', NOT_OFFERED: 'GiftCards.errors.NOT_OFFERED', UNAUTHORIZED: 'GiftCardDesk.errors.UNAUTHORIZED',
  FORBIDDEN: 'Api.forbidden',
};

export const ERROR_TEXTS: Record<string, Record<string, string>> = {
  'catalogue-get': {},
  'availability-days': { ...BOOKING_OFF, INVALID_MONTH: 'Api.invalidMonth', INVALID_DURATION: 'Reserve.errors.INVALID_DURATION' },
  'schedule-set': { MISSING_FIELDS: 'Api.scheduleMissing', UNKNOWN_SCHEDULE: 'Api.unknownSchedule', FAILED: 'ScheduleAdmin.switchError' },
  'availability-get': { ...BOOKING_OFF, INVALID_DATE: 'Api.invalidDate', INVALID_DURATION: 'Reserve.errors.INVALID_DURATION', TOO_SOON: 'Reserve.errors.TOO_SOON' },
  'booking-quote': { ...BOOKING_OFF, MISSING_FIELDS: 'Api.noServices' },
  'booking-create': {
    ...BOOKING_OFF, ...RESERVE, REFUSED: 'Reserve.errors.FAILED', EMAIL_NOT_VERIFIED: 'Reserve.errors.EMAIL_NOT_VERIFIED',
    TOO_MANY_REQUESTS: 'Reserve.errors.TOO_MANY_REQUESTS',
  },
  'booking-get': { ...BOOKING_OFF, ...BOOKING_SECRET },
  'booking-cancel': {
    ...BOOKING_OFF, ...BOOKING_SECRET, NOT_CONFIRMED: 'Api.notConfirmed', ALREADY_CANCELLED: 'ReservationCancel.alreadyCancelled',
    ALREADY_COMPLETED: 'ReservationCancel.alreadyCompleted', FAILED: 'ReservationCancel.error',
  },
  'booking-calendar': { ...BOOKING_OFF, ...BOOKING_SECRET },
  'verification-send': {
    INVALID_EMAIL: 'Reserve.errors.INVALID_EMAIL', TOO_MANY_REQUESTS: 'GiftCards.errors.TOO_MANY_REQUESTS', NOT_SENT: 'GiftCards.errors.NOT_SENT',
    NOT_CONFIGURED: 'Api.verificationNotConfigured',
  },
  'verification-confirm': { INVALID_CODE: 'GiftCards.errors.INVALID_CODE', NOT_CONFIGURED: 'Api.verificationNotConfigured' },
  'gift-card-options': {},
  'gift-card-purchase': { ...GIFTS, UNKNOWN_ITEM: 'GiftCards.errors.MISSING_ITEM' },
  'gift-card-purchase-get': { MISSING_TOKEN: 'Api.missingToken', NOT_FOUND: 'Api.purchaseNotFound' },
  'gift-card-get': DESK,
  'staff-gift-card-get': DESK,
  'staff-gift-card-redeem': {
    ...DESK, REDEEMED: 'GiftCardDesk.errors.REDEEMED', EXPIRED: 'GiftCardDesk.errors.EXPIRED', FAILED: 'GiftCardDesk.errors.FAILED',
    INVALID_AMOUNT: 'Api.redeemAmount', INSUFFICIENT_BALANCE: 'Api.balanceTooLow',
  },
  'promotions-list': {},
  'member-get': { NOT_FOUND: 'Api.memberNotFound' },
  'staff-member-get': { NOT_FOUND: 'Api.memberNotFound' },
  'payment-simulate': {
    MISSING_FIELDS: 'Api.paymentAction', NOT_SIMULATED: 'Api.notSimulated', NOT_FOUND: 'Api.paymentNotFound', EXPIRED: 'Api.paymentExpired',
    FAILED: 'SimulatedCheckout.failed',
  },
  'staff-session-create': {
    MISSING_FIELDS: 'Api.signInMissing', INVALID_PIN: 'Admin.pinWrong', NOT_CONFIGURED: 'Admin.pinNotConfigured', TOO_MANY_ATTEMPTS: 'Admin.pinTooMany',
  },
  'shop-get': {},
  'wallet-import': {
    MISSING_FIELDS: 'GiftCards.errors.EMAIL_NOT_VERIFIED', EMAIL_NOT_VERIFIED: 'GiftCards.errors.EMAIL_NOT_VERIFIED',
    NOT_CONFIGURED: 'Api.verificationNotConfigured',
  },
};

// The text of a code for an operation; undefined when none is named.
export function textKey(operation: string, code: string): string | undefined {
  return ERROR_TEXTS[operation]?.[code] ?? COMMON_TEXTS[code];
}
