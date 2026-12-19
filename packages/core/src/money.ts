import type { CurrencyCode, NormalizedMoney } from '@bank-manager/types';

export const RIALS_PER_TOMAN = 10;

export class MonetaryIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MonetaryIntegrityError';
  }
}

/**
 * Normalizes an integer IRR or IRT amount into the canonical IRR base unit.
 * Rejects floating-point numbers, NaN, Infinity, and unsafe integers.
 */
export function normalizeToIrr(amount: number, currency: CurrencyCode): NormalizedMoney {
  if (!Number.isSafeInteger(amount)) {
    throw new MonetaryIntegrityError(
      'Monetary amount must be a safe integer. Floating-point numbers are prohibited.',
    );
  }

  const amountIrr = currency === 'IRT' ? amount * RIALS_PER_TOMAN : amount;
  if (!Number.isSafeInteger(amountIrr)) {
    throw new MonetaryIntegrityError('Normalized IRR amount exceeds Number.MAX_SAFE_INTEGER.');
  }

  return {
    amountIrr,
    originalCurrency: currency,
    originalAmount: amount,
  };
}

/**
 * Converts an integer IRR amount to IRT only when evenly divisible by 10.
 * Never silently truncates or rounds sub-toman Rials.
 */
export function convertIrrToExactIrt(amountIrr: number): number {
  if (!Number.isSafeInteger(amountIrr)) {
    throw new MonetaryIntegrityError('IRR amount must be a safe integer.');
  }
  if (amountIrr % RIALS_PER_TOMAN !== 0) {
    throw new MonetaryIntegrityError(
      'IRR amount is not evenly divisible by 10 and cannot be represented as exact integer IRT.',
    );
  }
  return amountIrr / RIALS_PER_TOMAN;
}
