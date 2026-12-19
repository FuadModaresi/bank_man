import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import {
  BankAccountService,
  computeNextDueDate,
  estimateRecurringMonthlySummary,
  evaluateRecurringStatus,
  RecurringTransactionService,
  TransactionService,
} from '../src';
import { DexieDatabaseAdapter } from '../../database/src/dexie/adapter';

const createdAdapters: DexieDatabaseAdapter[] = [];

afterEach(async () => {
  while (createdAdapters.length > 0) {
    const adapter = createdAdapters.pop();
    if (adapter !== undefined) {
      await adapter.deleteDatabaseForTesting();
    }
  }
});

describe('RecurringTransactionService & date math', () => {
  it('advances weekly, monthly (with month-end clamping), and yearly (leap year) dates without drift', () => {
    expect(
      computeNextDueDate(
        '2026-01-05T09:00:00.000Z',
        '2026-01-05T09:00:00.000Z',
        'WEEKLY',
      ),
    ).toBe('2026-01-12T09:00:00.000Z');

    // Anchor Jan 31 -> Feb 28 (non-leap) -> Mar 31 (restores anchor day)
    const feb = computeNextDueDate(
      '2026-01-31T09:00:00.000Z',
      '2026-01-31T09:00:00.000Z',
      'MONTHLY',
    );
    expect(feb).toBe('2026-02-28T09:00:00.000Z');
    const mar = computeNextDueDate('2026-01-31T09:00:00.000Z', feb, 'MONTHLY');
    expect(mar).toBe('2026-03-31T09:00:00.000Z');

    // Leap year Feb 29 -> 2025 Feb 28
    expect(
      computeNextDueDate(
        '2024-02-29T09:00:00.000Z',
        '2024-02-29T09:00:00.000Z',
        'YEARLY',
      ),
    ).toBe('2025-02-28T09:00:00.000Z');
  });

  it('evaluates overdue, due today, upcoming, scheduled, paused, and completed states accurately', () => {
    const base = {
      id: '11111111-1111-4111-8111-111111111111',
      title: 'اجاره',
      accountId: '22222222-2222-4222-8222-222222222222',
      type: 'EXPENSE' as const,
      amount: 10000000,
      currency: 'IRT' as const,
      frequency: 'MONTHLY' as const,
      startDate: '2026-12-01T09:00:00.000Z',
      nextDueAt: '2026-12-19T09:00:00.000Z',
      reminderDaysBefore: 3,
      autoRecord: false,
      isActive: true,
      occurrenceCount: 0,
      createdAt: '2026-12-01T09:00:00.000Z',
      updatedAt: '2026-12-01T09:00:00.000Z',
    };

    expect(evaluateRecurringStatus(base, '2026-12-21T09:00:00.000Z')).toMatchObject({
      state: 'OVERDUE',
      daysUntilDue: -2,
      needsReminder: true,
      isDueNow: true,
    });
    expect(evaluateRecurringStatus(base, '2026-12-19T12:00:00.000Z')).toMatchObject({
      state: 'DUE_TODAY',
      daysUntilDue: 0,
      needsReminder: true,
      isDueNow: true,
    });
    expect(evaluateRecurringStatus(base, '2026-12-17T09:00:00.000Z')).toMatchObject({
      state: 'UPCOMING',
      daysUntilDue: 2,
      needsReminder: true,
      isDueNow: false,
    });
    expect(evaluateRecurringStatus(base, '2026-12-10T09:00:00.000Z')).toMatchObject({
      state: 'SCHEDULED',
      daysUntilDue: 9,
      needsReminder: false,
      isDueNow: false,
    });
    expect(
      evaluateRecurringStatus({ ...base, isActive: false }, '2026-12-21T09:00:00.000Z'),
    ).toMatchObject({
      state: 'PAUSED',
      needsReminder: false,
      isDueNow: false,
    });
    expect(
      evaluateRecurringStatus(
        { ...base, endDate: '2026-12-18T09:00:00.000Z' },
        '2026-12-19T09:00:00.000Z',
      ),
    ).toMatchObject({
      state: 'COMPLETED',
      needsReminder: false,
      isDueNow: false,
    });
  });

  it('persists encrypted rules in IndexedDB, posts idempotent transactions, skips, and auto-records safely', async () => {
    const dbName = `bm_rec_test_${String(Date.now())}_${String(Math.random()).slice(2)}`;
    const adapter = new DexieDatabaseAdapter({
      databaseName: dbName,
      encryptSensitiveFields: true,
    });
    createdAdapters.push(adapter);
    await adapter.initialize();

    const fixedNow = '2026-12-19T10:00:00.000Z';
    const clock = { nowIso: () => fixedNow };

    const bankSvc = new BankAccountService({
      banks: adapter.repositories.banks,
      accounts: adapter.repositories.accounts,
      clock,
    });
    const txSvc = new TransactionService({
      transactions: adapter.repositories.transactions,
      accounts: adapter.repositories.accounts,
      banks: adapter.repositories.banks,
      clock,
    });
    const recSvc = new RecurringTransactionService({
      recurringTransactions: adapter.repositories.recurringTransactions,
      accounts: adapter.repositories.accounts,
      transactionService: txSvc,
      clock,
    });

    const bank = await bankSvc.createBank({
      nameFa: 'بانک تست',
      code: 'REC',
      smsSenders: ['09000'],
    });
    const account = await bankSvc.createAccount({
      bankId: bank.id,
      title: 'حساب جاری',
      type: 'CHECKING',
      currency: 'IRR',
      identifiers: [{ kind: 'MASKED_CARD', maskedValue: '6037-****-****-9999', last4: '9999' }],
    });

    // Weekly auto-record rule starting 14 days ago -> should auto-post 3 occurrences (Dec 5, Dec 12, Dec 19)
    const secretNote = 'اشتراک محرمانه هفتگی';
    const weeklyRule = await recSvc.createRule({
      title: 'اینترنت',
      accountId: account.id,
      type: 'EXPENSE',
      amount: 100000,
      currency: 'IRT',
      frequency: 'WEEKLY',
      startDate: '2026-12-05T09:00:00.000Z',
      reminderDaysBefore: 2,
      autoRecord: true,
      description: secretNote,
    });

    // Verify description is encrypted at rest in raw IndexedDB
    const rawInspector = new Dexie(dbName);
    await rawInspector.open();
    const rawRule = (await rawInspector
      .table('recurringTransactions')
      .get(weeklyRule.id)) as Record<string, unknown>;
    rawInspector.close();

    expect(rawRule['description']).toBeUndefined();
    expect(rawRule['encryptedDescription']).toBeDefined();

    // Run auto-record twice -> second run must post 0 (idempotent)
    const firstRun = await recSvc.processAutoRecordRules(fixedNow);
    expect(firstRun).toEqual({ postedCount: 3, affectedRuleCount: 1 });
    const secondRun = await recSvc.processAutoRecordRules(fixedNow);
    expect(secondRun).toEqual({ postedCount: 0, affectedRuleCount: 0 });

    const txs = await adapter.repositories.transactions.query({ includeDeleted: false });
    expect(txs).toHaveLength(3);
    expect(txs[0]?.normalizedAmountIrr).toBe(1000000);

    const updatedWeekly = await adapter.repositories.recurringTransactions.getById(weeklyRule.id);
    expect(updatedWeekly?.nextDueAt).toBe('2026-12-26T09:00:00.000Z');
    expect(updatedWeekly?.occurrenceCount).toBe(3);
    expect(updatedWeekly?.description).toBe(secretNote);

    // Monthly rule with endDate matching startDate -> after skip, becomes COMPLETED (isActive=false)
    const singleRule = await recSvc.createRule({
      title: 'قسط پایانی',
      accountId: account.id,
      type: 'EXPENSE',
      amount: 5000000,
      currency: 'IRR',
      frequency: 'MONTHLY',
      startDate: '2026-12-19T09:00:00.000Z',
      endDate: '2026-12-19T09:00:00.000Z',
      reminderDaysBefore: 3,
      autoRecord: false,
    });

    const summary = estimateRecurringMonthlySummary(
      await adapter.repositories.recurringTransactions.listAll(),
      fixedNow,
    );
    expect(summary.activeRuleCount).toBe(2);
    expect(summary.dueNowCount).toBe(1);
    expect(summary.monthlyOutflowIrr).toBe(Math.round((1000000 * 52) / 12) + 5000000);

    const skipped = await recSvc.skipOccurrence(singleRule.id);
    expect(skipped.isActive).toBe(false);
    expect(evaluateRecurringStatus(skipped, fixedNow).state).toBe('COMPLETED');
  });
});
