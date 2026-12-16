// The services of the gift card routes (gift-cards).
import { settings } from '@/config';
import { emailVerificationOffered, isVerified } from '@/features/email-verification';
import { checkoutGift, giftCardChoices, giftCardsOffered, lookupGiftCard, purchaseOf, redeemGiftCard } from '@/features/gift-cards';
import { currency } from '@/features/money';
import { paymentSetup } from '@/features/payments';
import type { GiftCardsServices } from '@/api/v1/gift-cards';
import { authorize, errorTexts, language, money } from './common';

export function giftCardsServices(operation: string): GiftCardsServices {
  return {
    offered: giftCardsOffered, selling: settings.giftCards, live: settings.live, currency, choices: giftCardChoices,
    // A sheet only while the shop offers it (GET /shop's payment.sheet); otherwise the provider's page.
    buy: (fields, asked, sheet, requestKey) => checkoutGift(fields, asked, { sheet: paymentSetup().sheet ? sheet : null, requestKey }),
    verified: async (request, email, token) => !emailVerificationOffered || isVerified(request.headers.get('cookie'), email, token),
    purchase: purchaseOf, lookup: (code, asked) => lookupGiftCard(code, asked), redeem: (code, amount) => redeemGiftCard(code, amount ?? undefined),
    authorize, money, language, messages: errorTexts(operation),
  };
}
