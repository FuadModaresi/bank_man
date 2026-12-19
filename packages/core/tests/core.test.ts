import { describe, expect, it } from 'vitest';
import type { Transaction } from '@bank-manager/types';
import {
  calculateCashFlowIrr,
  convertIrrToExactIrt,
  MonetaryIntegrityError,
  normalizeToIrr,
  WebUnsupportedSmsBridge,
} from '../src/index';

describe('core money normalization', () => {
  it('normalizes IRT to canonical integer IRR', () => {
    expect(normalizeToIrr(50000, 'IRT')).toEqual({
      amountIrr: 500000,
      originalCurrency: 'IRT',
      originalAmount: 50000,
    });
  });

  it('rejects floating point amounts', () => {
    expect(() => normalizeToIrr(12.5, 'IRR')).toThrow(MonetaryIntegrityError);
    expect(() => convertIrrToExactIrt(105)).toThrow(MonetaryIntegrityError);
    expect(convertIrrToExactIrt(1000)).toBe(100);
  });
});

describe('core accounting integrity rules', () => {
  it('excludes internal transfers and soft-deleted transactions and separates refunds/fees', () => {
    const base = {
      accountId: '00000000-0000-4000-8000-000000000001',
      transactionAt: '2026-12-18T00:00:00.000Z',
      source: 'MANUAL' as const,
      createdAt: '2026-12-18T00:00:00.000Z',
      updatedAt: '2026-12-18T00:00:00.000Z',
    };

    // Synthetic unit-test fixtures (not persisted or shown in production UI)
    const fixtures: Transaction[] = [
      { ...base, id: '1', type: 'INCOME', amount: 100000, currency: 'IRT' }, // 1,000,000 IRR
      { ...base, id: '2', type: 'EXPENSE', amount: 250000, currency: 'IRR' },
      { ...base, id: '3', type: 'REFUND', amount: 50000, currency: 'IRR' },
      { ...base, id: '4', type: 'FEE', amount: 6000, currency: 'IRR' },
      { ...base, id: '5', type: 'TRANSFER', amount: 400000, currency: 'IRR' },
      {
        ...base,
        id: '6',
        type: 'EXPENSE',
        amount: 999999,
        currency: 'IRR',
        deletedAt: '2026-12-18T01:00:00.000Z',
      },
    ];

    expect(calculateCashFlowIrr(fixtures)).toEqual({
      totalIncomeIrr: 1000000,
      totalRefundIrr: 50000,
      totalExpenseIrr: 250000,
      totalFeeIrr: 6000,
      netCashFlowIrr: 794000,
      excludedTransferLegCount: 1,
      excludedDeletedCount: 1,
    });
  });
});

describe('WebUnsupportedSmsBridge', () => {
  it('explicitly reports SMS ingestion as unsupported on web', async () => {
    const bridge = new WebUnsupportedSmsBridge();
    const caps = await bridge.getCapabilities();
    expect(caps.platform).toBe('WEB_UNSUPPORTED');
    expect(caps.supportsLiveSmsCollection).toBe(false);
    expect(caps.supportsHistoricalInboxRead).toBe(false);
    expect(caps.supportsBackgroundProcessing).toBe(false);

    const readResult = await bridge.readHistoricalInbox({});
    expect(readResult.ok).toBe(false);
    expect(readResult.errorCode).toBe('UNSUPPORTED_PLATFORM');
  });
});
