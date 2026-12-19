import type { CurrencyCode, TransactionType } from '@bank-manager/types';

export interface ExtractedAmount {
  readonly amount: number;
  readonly currency: CurrencyCode;
  readonly amountIrr: number;
  readonly rawMatch: string;
}

/**
 * Extracts an integer monetary amount and currency (`IRR` or `IRT`) from a labeled line/phrase.
 * Rejects floating-point decimals rather than silently rounding.
 */
export function extractLabeledAmount(
  bodyNormalized: string,
  labels: readonly string[],
): { readonly value?: ExtractedAmount; readonly warning?: string } {
  for (const label of labels) {
    const pattern = new RegExp(
      `${label}\\s*[:=]?\\s*([0-9][0-9,٬\\s\\u200c]*)(?:\\.([0-9]+))?\\s*(ریال|تومان|IRR|IRT)?`,
      'i',
    );
    const match = pattern.exec(bodyNormalized);
    if (match === null) continue;

    const rawDigits = (match[1] ?? '').replace(/[,٬\s\u200c]/g, '');
    const fractional = match[2];
    if (fractional !== undefined && Number(fractional) !== 0) {
      return {
        warning: `Non-zero decimal amount detected for label "${label}"; floating-point amounts are rejected.`,
      };
    }

    const numeric = Number(rawDigits);
    if (!Number.isSafeInteger(numeric) || numeric <= 0) {
      return {
        warning: `Extracted integer amount for label "${label}" is out of safe bounds.`,
      };
    }

    const rawUnit = (match[3] ?? '').toUpperCase();
    const currency: CurrencyCode =
      rawUnit === 'تومان' || rawUnit === 'IRT' ? 'IRT' : 'IRR';
    const amountIrr = currency === 'IRT' ? numeric * 10 : numeric;
    if (!Number.isSafeInteger(amountIrr)) {
      return {
        warning: `Normalized IRR amount for label "${label}" exceeds safe integer bounds.`,
      };
    }

    return {
      value: {
        amount: numeric,
        currency,
        amountIrr,
        rawMatch: match[0].trim(),
      },
    };
  }

  return {};
}

/**
 * Extracts a signed/non-negative SMS-reported balance (always unverified).
 */
export function extractLabeledBalanceIrr(
  bodyNormalized: string,
  labels: readonly string[],
): { readonly balanceIrr?: number; readonly warning?: string } {
  const result = extractLabeledAmount(bodyNormalized, labels);
  if (result.warning !== undefined) {
    return { warning: result.warning };
  }
  if (result.value === undefined) {
    return {};
  }
  return { balanceIrr: result.value.amountIrr };
}

/**
 * Extracts a reference/tracking identifier when explicitly labeled.
 */
export function extractLabeledReference(
  bodyNormalized: string,
  labels: readonly string[],
): string | undefined {
  for (const label of labels) {
    const pattern = new RegExp(`${label}\\s*[:=#]?\\s*([A-Za-z0-9\\-_]{3,64})`, 'i');
    const match = pattern.exec(bodyNormalized);
    if (match !== null && match[1] !== undefined) {
      return match[1].trim().toUpperCase();
    }
  }
  return undefined;
}

/**
 * Extracts a masked card/account fragment (last 4 digits) without ever keeping full 16-digit PANs.
 */
export function extractMaskedIdentifierHint(bodyNormalized: string): string | undefined {
  // Match masked forms like 6037-****-****-1234 or *1234 or پایان 1234
  const masked = /\b(?:\d{4}[*\-xX]{4,12}(\d{4})|[*•]{2,6}(\d{4}))\b/.exec(bodyNormalized);
  if (masked !== null) {
    const last4 = masked[1] ?? masked[2];
    if (last4 !== undefined) return `****-${last4}`;
  }
  const suffix = /(?:کارت|حساب)\s*[:\-]?\s*\*?(\d{4})\b/.exec(bodyNormalized);
  if (suffix?.[1] !== undefined) {
    return `****-${suffix[1]}`;
  }
  return undefined;
}

/**
 * Detects transaction type from structured Persian/English intent markers.
 * Refund and Fee checks run before ordinary Income/Expense so they are never misclassified.
 */
export function detectTransactionType(
  bodyNormalized: string,
): { readonly type?: TransactionType; readonly matchedKeyword?: string } {
  const rules: readonly { readonly type: TransactionType; readonly keywords: readonly string[] }[] = [
    { type: 'REFUND', keywords: ['برگشت وجه', 'بازگشت وجه', 'استرداد', 'REFUND', 'REVERSAL'] },
    { type: 'FEE', keywords: ['کارمزد', 'هزینه پیامک', 'آبونمان', 'FEE', 'COMMISSION'] },
    { type: 'TRANSFER', keywords: ['انتقال', 'کارت به کارت', 'پایا', 'ساتنا', 'پل', 'TRANSFER'] },
    { type: 'INCOME', keywords: ['واریز', 'بستانکار', 'دریافت', 'CREDIT', 'DEPOSIT'] },
    { type: 'EXPENSE', keywords: ['برداشت', 'خرید', 'بدهکار', 'پرداخت', 'DEBIT', 'PURCHASE'] },
  ];

  const upper = bodyNormalized.toUpperCase();
  for (const rule of rules) {
    for (const kw of rule.keywords) {
      if (upper.includes(kw.toUpperCase())) {
        return { type: rule.type, matchedKeyword: kw };
      }
    }
  }
  return {};
}
