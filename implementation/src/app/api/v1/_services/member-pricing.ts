// The services of the member routes (member-pricing).
import { settings } from '@/config';
import { catalogue } from '@/content';
import { languageFor, localised } from '@/features/language';
import { lookupMember, memberPricingOffered } from '@/features/member-pricing';
import type { MemberPricingServices } from '@/api/v1/member-pricing';
import { authorize, errorTexts, language, money } from './common';

export function memberPricingServices(operation: string): MemberPricingServices {
  return {
    offered: settings.memberPricing && memberPricingOffered, lookup: lookupMember,
    itemName: (slug, asked) => catalogue.item(slug, languageFor(asked))?.title ?? slug,
    categoryName: (slug, asked) => catalogue.category(slug, languageFor(asked))?.name ?? slug,
    localised: (text, asked) => localised(text, languageFor(asked)),
    authorize, money, language, messages: errorTexts(operation),
  };
}
