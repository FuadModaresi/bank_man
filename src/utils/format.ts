import type {
  CurrencyCode,
  RecurrenceFrequency,
  RecurringDueState,
  TransactionType,
} from '@bank-manager/types';
import { formatIntegerMoney, formatPersianDateTime } from '@bank-manager/ui';

export function formatDisplayMoneyFromIrr(
  amountIrr: number,
  displayCurrency: CurrencyCode,
  locale: 'fa-IR' | 'en-US' = 'fa-IR',
): string {
  if (displayCurrency === 'IRR') {
    return formatIntegerMoney(amountIrr, 'IRR', locale);
  }
  // Never silently round sub-toman Rials; if evenly divisible by 10 display IRT, otherwise show IRR explicitly.
  if (amountIrr % 10 === 0) {
    return formatIntegerMoney(amountIrr / 10, 'IRT', locale);
  }
  return formatIntegerMoney(amountIrr, 'IRR', locale);
}

export function formatDateForSettings(
  isoTimestamp: string,
  calendarSystem: 'PERSIAN' | 'GREGORIAN',
): string {
  if (calendarSystem === 'PERSIAN') {
    return formatPersianDateTime(isoTimestamp);
  }
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return isoTimestamp;
  return new Intl.DateTimeFormat('en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function extractMonthKey(
  isoTimestamp: string,
  calendarSystem: 'PERSIAN' | 'GREGORIAN',
): string {
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return isoTimestamp.slice(0, 7);
  if (calendarSystem === 'PERSIAN') {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      year: 'numeric',
      month: '2-digit',
    }).format(d);
  }
  return isoTimestamp.slice(0, 7);
}

export const TRANSACTION_TYPE_LABEL_FA: Record<TransactionType, string> = {
  INCOME: 'درآمد',
  EXPENSE: 'هزینه',
  TRANSFER: 'انتقال داخلی',
  REFUND: 'بازگشت وجه',
  FEE: 'کارمزد',
};

export const TRANSACTION_SOURCE_LABEL_FA = {
  MANUAL: 'دستی',
  SMS: 'پیامک',
  FILE: 'فایل',
} as const;

export const ACCOUNT_TYPE_LABEL_FA = {
  CHECKING: 'جاری',
  SAVINGS: 'پس‌انداز',
  DEPOSIT: 'سپرده',
  LOAN: 'وام',
  WALLET: 'کیف پول',
  OTHER: 'سایر',
} as const;

export const RECURRENCE_FREQUENCY_LABEL_FA: Record<RecurrenceFrequency, string> = {
  WEEKLY: 'هفتگی',
  MONTHLY: 'ماهانه',
  YEARLY: 'سالانه',
};

export const RECURRING_DUE_STATE_LABEL_FA: Record<RecurringDueState, string> = {
  OVERDUE: 'عقب‌افتاده',
  DUE_TODAY: 'سررسید امروز',
  UPCOMING: 'نزدیک به سررسید',
  SCHEDULED: 'زمان‌بندی‌شده',
  PAUSED: 'متوقف',
  COMPLETED: 'پایان‌یافته',
};

export function formatDateOnlyForSettings(
  isoTimestamp: string,
  calendarSystem: 'PERSIAN' | 'GREGORIAN',
): string {
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return isoTimestamp.slice(0, 10);
  if (calendarSystem === 'PERSIAN') {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  }
  return new Intl.DateTimeFormat('en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function formatRelativeDaysFa(daysUntilDue: number): string {
  if (daysUntilDue === 0) return 'امروز';
  if (daysUntilDue === 1) return 'فردا';
  if (daysUntilDue > 1) return `${daysUntilDue.toLocaleString('fa-IR')} روز دیگر`;
  const overdue = Math.abs(daysUntilDue);
  return overdue === 1 ? '۱ روز گذشته' : `${overdue.toLocaleString('fa-IR')} روز گذشته`;
}

export function parseLocalizedPositiveInt(raw: string): number | null {
  const ascii = raw
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[,،\s_]/g, '');
  if (!/^\d+$/.test(ascii)) return null;
  const parsed = Number(ascii);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

