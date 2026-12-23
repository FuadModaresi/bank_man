/**
 * Phone number normalization for SMS gateway delivery.
 * Iranian local formats (`0912...`) are converted to E.164 (`+98912...`) so the
 * same OTP record works across Kavenegar, SMS.ir, Mellipayamak, and Twilio.
 */

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** Converts Persian (۰-۹) and Arabic-Indic (٠-٩) digits to ASCII digits. */
export function toLatinDigits(input: string): string {
  return input.replace(/[۰-۹٠-٩]/g, (ch) => {
    const persianIndex = PERSIAN_DIGITS.indexOf(ch);
    if (persianIndex >= 0) return String(persianIndex);
    const arabicIndex = ARABIC_INDIC_DIGITS.indexOf(ch);
    return arabicIndex >= 0 ? String(arabicIndex) : ch;
  });
}

/**
 * Normalizes a phone number to E.164-like `+<digits>` or returns null when invalid.
 * Accepted inputs:
 *  - Iranian local: `09121234567`, `9121234567`, `+989121234567`, `00989121234567`
 *  - International: `+14155552671`, `00447911123456`
 */
export function normalizePhoneNumber(raw: string): string | null {
  const latin = toLatinDigits(raw).trim().replace(/[\s\-().]/g, '');
  if (!/^\+?\d{8,18}$/.test(latin)) return null;

  let digits = latin.startsWith('+') ? latin.slice(1) : latin;
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }

  // Iranian mobile numbers: 09xxxxxxxxx / 9xxxxxxxxx
  if (/^0?9\d{9}$/.test(digits)) {
    return `+98${digits.replace(/^0/, '')}`;
  }
  // Iran country code without plus: 989xxxxxxxxx
  if (/^98\d{10}$/.test(digits)) {
    return `+${digits}`;
  }
  // Any other international number with 8..15 digits
  if (digits.length < 8 || digits.length > 15) return null;
  return `+${digits}`;
}

/** Masks the middle digits so phone numbers can be referenced in logs safely. */
export function maskPhoneNumber(normalizedPhone: string): string {
  if (normalizedPhone.length <= 7) return '***';
  return `${normalizedPhone.slice(0, 6)}***${normalizedPhone.slice(-3)}`;
}
