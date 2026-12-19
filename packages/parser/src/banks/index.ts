import type { BankSmsParserStrategy } from '../types';

/**
 * Production default bank parser registry.
 * Intentionally empty until verified, anonymized real Iranian bank SMS samples are provided.
 * Use `SyntheticTemplateBankParser` explicitly in unit tests and synthetic verification only.
 */
export function getRegisteredBankParsers(): readonly BankSmsParserStrategy[] {
  return [];
}

export { SyntheticTemplateBankParser } from './synthetic-bank-template';
