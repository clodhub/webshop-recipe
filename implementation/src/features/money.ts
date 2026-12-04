// Prices in the shop's currency (the money component's setting), for server and browser code.
import { formatMoney, installedSettings, minorDigits } from '../../components/money/web/index.ts';

export const currency: string = installedSettings().currency;
export const currencyDigits: number = minorDigits(currency);

export function price(amount: number, language: string): string {
  return formatMoney(amount, currency, language);
}
