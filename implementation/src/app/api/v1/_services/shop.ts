// The services of the web shop's own routes.
import { settings } from '@/config';
import { legalPage, legalPages, postalAddress, shop } from '@/content';
import { bookingOffered, bookingsOf } from '@/features/booking';
import { bookingTerms } from '@/features/booking-web';
import { emailVerificationOffered, tokenAddress } from '@/features/email-verification';
import { cardsOf, giftCardsOffered, purchasesOf, type PurchaseView } from '@/features/gift-cards';
import { geocodingConfigured, homeVisitTerms, homeVisitsOffered } from '@/features/home-visits';
import { activeSchedule, bookingCalendar, hoursText } from '@/features/hours';
import { defaultLocale, languageFor, localised, locales, pathPrefix } from '@/features/language';
import { memberPricingOffered, membersOf } from '@/features/member-pricing';
import { currency } from '@/features/money';
import { paymentSetup, paymentsOffered } from '@/features/payments';
import { promotionsOffered } from '@/features/promotions';
import { messagesFor } from '@/i18n/request';
import { publicCard, purchaseAnswer } from '@/api/v1/gift-cards';
import { memberView } from '@/api/v1/member-pricing';
import { bookingView } from '@/api/v1/reservations';
import type { Kept, ShopFacts, ShopServices, WalletServices } from '@/api/v1/shop';
import { errorTexts, language, money } from './common';
import { memberPricingServices } from './member-pricing';
import { reservationsServices } from './reservations';

const site = settings.siteAddress;

const bookingOn = () => settings.booking && bookingOffered;

const address = (path: string | null | undefined) => (path ? new URL(path, `${site}/`).toString() : null);

async function shopFacts(asked: string): Promise<ShopFacts> {
  const chosen = languageFor(asked);
  const { schedule, updatedAt } = await activeSchedule();
  const common = (await messagesFor(chosen)).Common as Record<string, string>;
  const terms = homeVisitTerms();
  const features = {
    booking: bookingOn(), homeVisits: bookingOn() && homeVisitsOffered && terms !== null, giftCards: settings.giftCards && giftCardsOffered,
    promotions: settings.promotions && promotionsOffered, memberPricing: settings.memberPricing && memberPricingOffered,
  };
  const name = (text: Record<string, string> | undefined) => (text ? localised(text, chosen) || null : null);
  return {
    name: shop.name, legalName: shop.legalName || null, tagline: localised(shop.tagline, chosen), description: localised(shop.description, chosen), siteAddress: site,
    contact: { email: shop.email, phone: shop.phone || null, whatsapp: shop.whatsapp || null },
    address: shop.address
      ? { street: shop.address.street || null, city: shop.address.city || null, postalCode: shop.address.postalCode || null, region: shop.address.region || null,
          country: shop.address.country || null, text: postalAddress() }
      : null,
    position: shop.geo ?? null, timeZone: bookingCalendar.timeZone, currency, defaultLanguage: defaultLocale, languages: [...locales],
    openingHours: {
      schedule: schedule.id, name: name(schedule.name), text: hoursText(schedule, chosen, { byAppointment: common.byAppointment, closed: common.closed }),
      days: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, windows: [...(schedule.hours[String(day)] ?? [])], byAppointment: schedule.byAppointmentDays?.includes(day) ?? false })),
      updatedAt: updatedAt ? updatedAt.toISOString() : null,
      schedules: bookingCalendar.schedules.map((entry) => ({ id: entry.id, name: name(entry.name) })),
    },
    features,
    booking: !features.booking ? null : {
      depositPercent: bookingTerms.depositPercent, freeCancellationHours: bookingTerms.freeCancellationHours, leadDays: bookingTerms.leadDays,
      minimumMinutes: bookingTerms.minimumMinutes, maximumMinutes: bookingTerms.maximumMinutes, gapMinutes: bookingTerms.gapMinutes,
      maximumLines: bookingTerms.maximumLines,
      homeVisits: features.homeVisits && terms ? {
        radiusKm: terms.settings.radiusKm, calloutFee: terms.settings.calloutFee, minimumMinutes: terms.settings.minimumMinutes,
        travelMinutes: terms.settings.travelMinutes, items: [...terms.eligibleSlugs], geocoding: geocodingConfigured(),
      } : null,
    },
    legal: legalPages().map((page) => ({ page, title: legalPage(page, chosen)?.title ?? page, url: `${site}${pathPrefix(chosen)}/legal/${page}` })),
    live: settings.live,
    payment: paymentOffer(),
    images: { logo: address(shop.images.logo), hero: address(shop.images.hero) },
  };
}

// Apple Pay and Google Pay wait for the apps' merchant answers.
function paymentOffer(): ShopFacts['payment'] {
  if (!paymentsOffered) return { provider: null, mode: settings.live ? 'live' : 'simulated', sheet: false, publishableKey: null, applePay: false, googlePay: false };
  const setup = paymentSetup();
  return { provider: 'stripe', mode: setup.mode, sheet: setup.sheet, publishableKey: setup.mode === 'live' ? setup.publishableKey : null, applePay: false, googlePay: false };
}

// When a purchase stops mattering: an unpaid one when its checkout ends (never for an app's sheet), a paid one when the last of its
// cards expires or is used up.
function purchaseEnd(purchase: PurchaseView): Date | null {
  if (purchase.status !== 'paid') return purchase.expiresAt === null ? null : new Date(purchase.expiresAt);
  const ends = purchase.cards.map((card) => Date.parse(card.status === 'redeemed' && card.redeemedAt ? card.redeemedAt : card.expiresAt));
  return ends.length ? new Date(Math.max(...ends)) : null;
}

// What an address has that still matters, each with its own route's answer: bookings that have not ended (in any state), cards
// it bought or received that can still be used, its purchases, and its active member codes.
async function walletItems(email: string, asked: string, now: Date): ReturnType<WalletServices['items']> {
  const amount = (value: number) => money(value, asked);
  const gifts = giftCardsOffered;
  const [bookings, cards, purchases, members] = await Promise.all([
    bookingOn() ? bookingsOf(email, now) : [], gifts ? cardsOf(email, asked) : [], gifts ? purchasesOf(email, asked) : [],
    settings.memberPricing && memberPricingOffered ? membersOf(email) : [],
  ]);
  const bookingServices = reservationsServices('booking-get');
  const memberServices = memberPricingServices('member-get');
  const matters = (item: Kept) => item.expiresAt === null || item.expiresAt.getTime() > now.getTime();
  return {
    bookings: bookings.map((booking) => ({ id: booking.id, secret: booking.token, answer: bookingView(booking, bookingServices, asked), expiresAt: booking.endsAt })),
    giftCards: cards.filter((card) => card.status === 'issued')
      .map((card) => ({ id: card.code, secret: card.code, answer: publicCard(card, amount), expiresAt: new Date(card.expiresAt) })),
    giftCardPurchases: purchases.map((purchase) => ({ id: purchase.id, secret: purchase.token, answer: purchaseAnswer(purchase, amount), expiresAt: purchaseEnd(purchase) }))
      .filter(matters),
    members: members.filter((member) => member.status === 'active')
      .map((member) => ({ id: member.code, secret: member.code, answer: memberView(member, memberServices, asked), expiresAt: new Date(member.expiresAt) })),
  };
}

const wallet: WalletServices = { offered: emailVerificationOffered, address: tokenAddress, items: walletItems };

export function shopServices(operation: string): ShopServices {
  return { facts: shopFacts, wallet, money, language, messages: errorTexts(operation) };
}
