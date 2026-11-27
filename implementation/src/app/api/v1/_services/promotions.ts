// The services of the promotions route (promotions).
import { settings } from '@/config';
import { activePromotionPrices, promotionsOffered } from '@/features/promotions';
import type { PromotionsServices } from '@/api/v1/promotions';
import { errorTexts, language, money } from './common';

export function promotionsServices(operation: string): PromotionsServices {
  return { offered: settings.promotions && promotionsOffered, active: activePromotionPrices, money, language, messages: errorTexts(operation) };
}
