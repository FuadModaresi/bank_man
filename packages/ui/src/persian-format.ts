import type { CurrencyCode } from '@bank-manager/types';

/**
 * Presentation-layer Persian (Jalali) calendar formatting.
 * Internal storage always uses ISO 8601 UTC timestamps.
 */
export function formatPersianDateTime(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return isoTimestamp;
  }
  return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Presentation-layer integer monetary formatter supporting IRR and IRT.
 * Does not perform floating-point rounding.
 */
export function formatIntegerMoney(amount: number, currency: CurrencyCode, locale: 'fa-IR' | 'en-US' = 'fa-IR'): string {
  const formatted = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 0,
  }).format(amount);
  const unit = locale === 'fa-IR' ? (currency === 'IRR' ? 'ریال' : 'تومان') : currency;
  return `${formatted} ${unit}`;
}
