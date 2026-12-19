import { describe, expect, it } from 'vitest';
import {
  buildDeduplicationFingerprint,
  normalizeDigits,
  normalizeSender,
  normalizeSmsBody,
  ParserEngine,
} from '../src/index';

describe('parser normalization (synthetic fixtures)', () => {
  it('converts Persian and Arabic-Indic digits to ASCII', () => {
    expect(normalizeDigits('۱۲۳۴۵۶۷۸۹۰')).toBe('1234567890');
    expect(normalizeDigits('١٢٣٤٥٦٧٨٩٠')).toBe('1234567890');
    expect(normalizeDigits('مبلغ: ۲۵۰,۰۰۰ ریال')).toBe('مبلغ: 250,000 ریال');
  });

  it('normalizes sender and Arabic letters in body', () => {
    expect(normalizeSender('+98 3000 0000')).toBe('030000000');
    expect(normalizeSender('+۹۸ 3000 0000')).toBe('030000000');
    expect(normalizeSender(' synth_bank ')).toBe('SYNTH_BANK');
    expect(normalizeSmsBody('واريز   به كارت  ۱۲۳۴')).toBe('واریز به کارت 1234');
  });

  it('prioritizes reference numbers in deduplication fingerprint', () => {
    const withRef = buildDeduplicationFingerprint({
      bankCode: 'SYNTH',
      referenceNumber: 'ABC-991',
      amountIrr: 10000,
      transactionAtMinuteIso: '2026-12-18T10:00',
    });
    expect(withRef).toBe('REF:SYNTH:ABC-991');
  });

  it('preserves unmatched messages cleanly when no bank strategy is registered', () => {
    const engine = new ParserEngine([]);
    const result = engine.parse('SYNTH_SENDER', 'SYNTHETIC TEST MESSAGE 123', '2026-12-18T10:00:00.000Z');
    expect(result.matched).toBe(false);
    expect(result.errors).toEqual([]);
  });
});
