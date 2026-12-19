/**
 * Pure algorithmic Jalali (Solar Hijri) -> Gregorian date conversion.
 * Based on the standard Kazimierz M. Borkowski / jalaali arithmetic identity (no external deps).
 */
export function jalaliToGregorian(
  jy: number,
  jm: number,
  jd: number,
): { readonly year: number; readonly month: number; readonly day: number } {
  const gy0 = jy <= 979 ? 621 : 1600;
  const jyAdj = jy <= 979 ? jy : jy - 979;
  const days =
    365 * jyAdj +
    Math.floor(jyAdj / 33) * 8 +
    Math.floor(((jyAdj % 33) + 3) / 4) +
    78 +
    jd +
    (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);

  let gy = gy0 + 400 * Math.floor(days / 146097);
  let rem = days % 146097;
  if (rem > 36524) {
    gy += 100 * Math.floor(--rem / 36524);
    rem %= 36524;
    if (rem >= 365) rem += 1;
  }
  gy += 4 * Math.floor(rem / 1461);
  rem %= 1461;
  if (rem > 365) {
    gy += Math.floor((rem - 1) / 365);
    rem = (rem - 1) % 365;
  }
  let gd = rem + 1;
  const isLeap = (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0;
  const salA = [0, 31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 0;
  for (gm = 1; gm <= 12; gm += 1) {
    const dim = salA[gm] ?? 0;
    if (gd <= dim) break;
    gd -= dim;
  }

  return { year: gy, month: gm, day: gd };
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * Extracts a date/time from normalized SMS text and converts to ISO 8601 UTC string.
 * Supports both Jalali (`1405/09/27 14:35`) and Gregorian (`2026-12-18 14:35`) timestamps.
 * Falls back cleanly to `undefined` (letting caller keep `receivedAt` distinct from `transactionAt`).
 */
export function extractTransactionTimestampIso(bodyNormalized: string): string | undefined {
  // Check Gregorian YYYY-MM-DD or YYYY/MM/DD with optional HH:mm[:ss]
  const gregMatch = /\b(20\d{2})[/\-](\d{1,2})[/\-](\d{1,2})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?\b/.exec(
    bodyNormalized,
  );
  if (gregMatch !== null) {
    const y = Number(gregMatch[1]);
    const m = Number(gregMatch[2]);
    const d = Number(gregMatch[3]);
    const hh = Number(gregMatch[4] ?? 0);
    const mm = Number(gregMatch[5] ?? 0);
    const ss = Number(gregMatch[6] ?? 0);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && hh <= 23 && mm <= 59 && ss <= 59) {
      return `${String(y)}-${pad2(m)}-${pad2(d)}T${pad2(hh)}:${pad2(mm)}:${pad2(ss)}.000Z`;
    }
  }

  // Check Jalali 13xx/14xx date with optional HH:mm[:ss]
  const jalaliMatch = /\b(1[34]\d{2})[/\-](\d{1,2})[/\-](\d{1,2})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?\b/.exec(
    bodyNormalized,
  );
  if (jalaliMatch !== null) {
    const jy = Number(jalaliMatch[1]);
    const jm = Number(jalaliMatch[2]);
    const jd = Number(jalaliMatch[3]);
    const hh = Number(jalaliMatch[4] ?? 0);
    const mm = Number(jalaliMatch[5] ?? 0);
    const ss = Number(jalaliMatch[6] ?? 0);
    if (jm >= 1 && jm <= 12 && jd >= 1 && jd <= 31 && hh <= 23 && mm <= 59 && ss <= 59) {
      const g = jalaliToGregorian(jy, jm, jd);
      return `${String(g.year)}-${pad2(g.month)}-${pad2(g.day)}T${pad2(hh)}:${pad2(mm)}:${pad2(ss)}.000Z`;
    }
  }

  return undefined;
}
