/**
 * Security guards preventing accidental leakage of financial data or card numbers into logs.
 */

const CARD_PAN_PATTERN = /\b(?:\d[ -]*?){16}\b/g;

/**
 * Masks any 16-digit PAN sequence in text before diagnostic output.
 */
export function redactSensitiveText(input: string): string {
  return input.replace(CARD_PAN_PATTERN, (match) => {
    const digits = match.replace(/[^\d]/g, '');
    if (digits.length !== 16) return match;
    return `${digits.slice(0, 4)}-****-****-${digits.slice(12)}`;
  });
}

/**
 * Forbidden keys that must never appear in telemetry, server requests, or diagnostic logs.
 */
export const FORBIDDEN_SERVER_FIELDS: readonly string[] = [
  'rawSmsBody',
  'smsBody',
  'transactionDescription',
  'transactionAmount',
  'accountBalance',
  'fullCardNumber',
  'pan',
  'databaseKey',
  'backupPassword',
  'privateSigningKey',
];
