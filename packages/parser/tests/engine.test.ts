import { describe, expect, it } from 'vitest';
import type { ParserRun, RawSmsMessage, RawSmsRepository, SmsProcessingStatus } from '@bank-manager/types';
import {
  calculateConfidenceScore,
  detectDuplicateCandidate,
  detectTransactionType,
  executeParserAndRecordRun,
  getRegisteredBankParsers,
  jalaliToGregorian,
  ParserEngine,
  SyntheticTemplateBankParser,
} from '../src/index';

/**
 * ALL FIXTURES BELOW ARE CLEARLY SYNTHETIC TEST EXAMPLES.
 * Real Iranian bank SMS parsers will only be added once anonymized real examples are provided.
 */
describe('Phase 5 ParserEngine (SYNTHETIC FIXTURES ONLY)', () => {
  it('keeps production default bank parser registry intentionally empty', () => {
    expect(getRegisteredBankParsers()).toEqual([]);
  });

  it('converts Jalali dates deterministically to Gregorian', () => {
    // 1405-01-01 SH === 2026-03-21 AD (Nowruz 1405)
    expect(jalaliToGregorian(1405, 1, 1)).toEqual({ year: 2026, month: 3, day: 21 });
  });

  it('parses a complete synthetic Persian expense SMS with HIGH confidence', () => {
    const engine = new ParserEngine([new SyntheticTemplateBankParser()]);
    const syntheticBody = [
      '[SYNTH_BANK]',
      'خرید از کارت 6037-****-****-4321',
      'مبلغ: ۲۵۰,۰۰۰ تومان',
      'مانده: ۱,۵۰۰,۰۰۰ ریال',
      'کد پیگیری: TRK-8821',
      'تاریخ: ۱۴۰۵/۰۱/۰۱ ۱۴:۳۰',
    ].join('\n');

    const result = engine.parse('+9830000000', syntheticBody, '2026-03-21T14:32:00.000Z');

    expect(result.matched).toBe(true);
    expect(result.confidence).toBe('HIGH');
    expect(result.confidenceScore).toBe(1);
    expect(result.warnings).toEqual([]);
    expect(result.errors).toEqual([]);
    expect(result.parsed).toEqual({
      bankCode: 'SYNTH',
      type: 'EXPENSE',
      amount: 250000,
      currency: 'IRT',
      transactionAt: '2026-03-21T14:30:00.000Z',
      referenceNumber: 'TRK-8821',
      observedBalanceIrr: 1500000,
      maskedAccountOrCard: '****-4321',
    });
  });

  it('prioritizes REFUND and FEE classification over ordinary INCOME/EXPENSE', () => {
    expect(detectTransactionType('واریز برگشت وجه خرید').type).toBe('REFUND');
    expect(detectTransactionType('برداشت کارمزد انتقال').type).toBe('FEE');
    expect(detectTransactionType('انتقال کارت به کارت').type).toBe('TRANSFER');
  });

  it('rejects floating-point decimal amounts instead of rounding', () => {
    const engine = new ParserEngine([new SyntheticTemplateBankParser()]);
    const result = engine.parse(
      'SYNTHBANK',
      'خرید مبلغ: 1200.75 ریال',
      '2026-12-18T10:00:00.000Z',
    );
    expect(result.matched).toBe(false);
    expect(result.warnings.some((w) => w.includes('floating-point'))).toBe(true);
  });

  it('prioritizes reference number matching in duplicate detection', () => {
    const existing = new Set(['REF:SYNTH:TRK-8821']);
    const dup = detectDuplicateCandidate(
      {
        bankCode: 'SYNTH',
        referenceNumber: 'trk-8821',
        amountIrr: 999999,
        transactionAtMinuteIso: '2026-12-18T10:00',
      },
      existing,
    );
    expect(dup.isDuplicate).toBe(true);
    expect(dup.reason).toBe('REFERENCE_MATCH');
  });

  it('reduces confidence score when warnings occur', () => {
    const scored = calculateConfidenceScore({
      senderMatched: true,
      hasAmount: true,
      hasExplicitCurrency: true,
      hasTransactionType: true,
      hasReferenceNumber: false,
      hasParsedTimestamp: false,
      hasMaskedIdentifier: false,
      warningCount: 2,
    });
    expect(scored.score).toBe(0.5);
    expect(scored.level).toBe('LOW');
  });

  it('preserves original SMS safely when a strategy fails or throws', async () => {
    const recorded: { run: ParserRun; status: SmsProcessingStatus }[] = [];
    const repoStub: RawSmsRepository = {
      getById: async () => null,
      findByContentHash: async () => null,
      listByStatus: async () => [],
      enqueue: async () => {},
      recordParserRun: async (run, nextStatus) => {
        recorded.push({ run, status: nextStatus });
      },
    };

    const brokenStrategy = {
      parserId: 'bank.synthetic_faulty',
      parserVersion: '1.0.0',
      bankCode: 'FAULTY',
      canHandle: () => true,
      parse: () => {
        throw new Error('simulated parse crash');
      },
    };

    const message: RawSmsMessage = {
      id: '99999999-9999-4999-8999-999999999999',
      senderRaw: 'SYNTH_FAULTY',
      senderNormalized: 'SYNTH_FAULTY',
      body: 'original synthetic text preserved',
      receivedAt: '2026-12-18T10:00:00.000Z',
      ingestedAt: '2026-12-18T10:00:01.000Z',
      contentHash: 'hash-1',
      processingStatus: 'PENDING',
      attemptCount: 0,
      origin: 'LIVE_RECEIVER',
      createdAt: '2026-12-18T10:00:01.000Z',
      updatedAt: '2026-12-18T10:00:01.000Z',
    };

    const outcome = await executeParserAndRecordRun({
      engine: new ParserEngine([brokenStrategy]),
      message,
      rawSmsRepository: repoStub,
      runId: 'run-1',
      executedAt: '2026-12-18T10:00:02.000Z',
    });

    expect(outcome.nextStatus).toBe('FAILED');
    expect(outcome.run.status).toBe('ERROR');
    expect(message.body).toBe('original synthetic text preserved');
    expect(recorded).toHaveLength(1);
  });
});
