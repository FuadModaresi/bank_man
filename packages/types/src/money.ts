/**
 * Monetary domain types.
 *
 * All monetary amounts are strictly integer values — NEVER floating-point numbers.
 * Internal canonical base unit: Iranian Rial (IRR) integer (`1 IRT = 10 IRR`).
 * Display layers may format values in either IRR or IRT based on AppSettings.
 */

export type CurrencyCode = 'IRR' | 'IRT';

/** Nominal brand to prevent mixing raw unvalidated numbers with integer Rial amounts. */
export type IntegerMinorAmount = number & { readonly __brand: 'IntegerMinorAmount' };

export interface MoneyValue {
  /** Integer amount expressed in `currency`. Must satisfy Number.isSafeInteger. */
  readonly amount: number;
  readonly currency: CurrencyCode;
}

export interface NormalizedMoney {
  /** Canonical integer amount normalized to IRR (1 IRT = 10 IRR). */
  readonly amountIrr: number;
  /** Original currency reported by user input or SMS source. */
  readonly originalCurrency: CurrencyCode;
  /** Original integer amount before normalization. */
  readonly originalAmount: number;
}
