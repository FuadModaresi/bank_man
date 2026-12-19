import { describe, expect, it } from 'vitest';
import {
  appSettingsSchema,
  bankSchema,
  maskedIdentifierSchema,
  safePositiveIntegerAmountSchema,
  transactionSchema,
} from '../src/schemas';

describe('validation schemas', () => {
  it('rejects floating-point monetary values', () => {
    expect(safePositiveIntegerAmountSchema.safeParse(1500.5).success).toBe(false);
    expect(safePositiveIntegerAmountSchema.safeParse(0).success).toBe(false);
    expect(safePositiveIntegerAmountSchema.safeParse(-100).success).toBe(false);
    expect(safePositiveIntegerAmountSchema.safeParse(150000).success).toBe(true);
  });

  it('rejects unmasked 16-digit PAN card numbers', () => {
    const unmasked = maskedIdentifierSchema.safeParse({
      id: '11111111-1111-4111-8111-111111111111',
      kind: 'MASKED_CARD',
      maskedValue: '6037-9971-0000-1234',
    });
    expect(unmasked.success).toBe(false);

    const masked = maskedIdentifierSchema.safeParse({
      id: '11111111-1111-4111-8111-111111111111',
      kind: 'MASKED_CARD',
      maskedValue: '6037-****-****-1234',
      last4: '1234',
    });
    expect(masked.success).toBe(true);
  });

  it('accepts a valid synthetic transaction contract shape', () => {
    const result = transactionSchema.safeParse({
      id: '11111111-1111-4111-8111-111111111111',
      accountId: '22222222-2222-4222-8222-222222222222',
      type: 'EXPENSE',
      amount: 250000,
      currency: 'IRR',
      transactionAt: '2026-12-18T10:00:00.000Z',
      source: 'MANUAL',
      createdAt: '2026-12-18T10:00:00.000Z',
      updatedAt: '2026-12-18T10:00:00.000Z',
    });
    expect(result.success).toBe(true);
  });

  it('validates bank and appSettings enforcing raw SMS backup opt-in default false', () => {
    expect(
      bankSchema.safeParse({
        id: '11111111-1111-4111-8111-111111111111',
        nameFa: 'بانک نمونه',
        smsSenders: ['030000000'],
        isActive: true,
        createdAt: '2026-12-18T10:00:00.000Z',
        updatedAt: '2026-12-18T10:00:00.000Z',
      }).success,
    ).toBe(true);

    expect(
      appSettingsSchema.safeParse({
        id: 'singleton',
        locale: 'fa-IR',
        calendarSystem: 'PERSIAN',
        displayCurrency: 'IRT',
        autoSmsParsingEnabled: true,
        includeRawSmsInBackupByDefault: true,
        lockTimeoutSeconds: 60,
        schemaVersion: 1,
        updatedAt: '2026-12-18T10:00:00.000Z',
      }).success,
    ).toBe(false);
  });
});
