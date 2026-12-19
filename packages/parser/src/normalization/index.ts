const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/**
 * Converts Persian (۰-۹) and Arabic-Indic (٠-٩) digits to ASCII Latin digits (0-9).
 */
export function normalizeDigits(input: string): string {
  let out = '';
  for (const ch of input) {
    const faIndex = PERSIAN_DIGITS.indexOf(ch);
    if (faIndex !== -1) {
      out += String(faIndex);
      continue;
    }
    const arIndex = ARABIC_DIGITS.indexOf(ch);
    if (arIndex !== -1) {
      out += String(arIndex);
      continue;
    }
    out += ch;
  }
  return out;
}

/**
 * Normalizes SMS sender identifiers for deterministic bank matching.
 */
export function normalizeSender(senderRaw: string): string {
  return normalizeDigits(senderRaw)
    .replace(/\s+/g, '')
    .replace(/^\+98/, '0')
    .trim()
    .toUpperCase();
}

/**
 * Normalizes Arabic letter variants, digits, and excess whitespace without destroying message content.
 */
export function normalizeSmsBody(body: string): string {
  return normalizeDigits(body)
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export * from './extractors';
export * from './date-extractor';
export * from './sample-analyzer';
