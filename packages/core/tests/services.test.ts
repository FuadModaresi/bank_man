import { describe, expect, it } from 'vitest';
import type {
  Account,
  AccountRepository,
  Bank,
  BankRepository,
  Category,
  CategoryRepository,
  EntityId,
  IsoTimestamp,
  Transaction,
  TransactionAudit,
  TransactionQueryFilter,
  TransactionRepository,
} from '@bank-manager/types';
import {
  BankAccountService,
  calculateCashFlowIrr,
  CategoryService,
  DomainRuleError,
  summarizeAccounts,
  summarizeByCategoryIrr,
  summarizeByMonthIrr,
  TransactionService,
} from '../src/index';

/**
 * TEST-ONLY ephemeral repository harness.
 * Never exported from `@bank-manager/core`; production persistence lands in Phase 4 (Dexie / SQLCipher).
 */
function createTestHarness() {
  const bankStore = new Map<EntityId, Bank>();
  const accountStore = new Map<EntityId, Account>();
  const categoryStore = new Map<EntityId, Category>();
  const txStore = new Map<EntityId, Transaction>();
  const audits: TransactionAudit[] = [];

  let idCounter = 1;
  let tick = 0;

  const ids = {
    nextId: () => `00000000-0000-4000-8000-${String(idCounter++).padStart(12, '0')}`,
  };
  const clock = {
    nowIso: () => new Date(Date.UTC(2026, 11, 18, 10, 0, tick++)).toISOString(),
  };

  const banks: BankRepository = {
    getById: async (id) => bankStore.get(id) ?? null,
    listAll: async (opt) =>
      Array.from(bankStore.values()).filter((b) => (opt?.activeOnly ? b.isActive : true)),
    upsert: async (bank) => {
      bankStore.set(bank.id, bank);
    },
  };

  const accounts: AccountRepository = {
    getById: async (id) => accountStore.get(id) ?? null,
    listByBank: async (bankId) =>
      Array.from(accountStore.values()).filter((a) => a.bankId === bankId),
    listAll: async () => Array.from(accountStore.values()),
    upsert: async (acc) => {
      accountStore.set(acc.id, acc);
    },
    softDelete: async (id, deletedAt: IsoTimestamp) => {
      const existing = accountStore.get(id);
      if (existing !== undefined) {
        accountStore.set(id, { ...existing, deletedAt, updatedAt: deletedAt });
      }
    },
  };

  const categories: CategoryRepository = {
    getById: async (id) => categoryStore.get(id) ?? null,
    listAll: async (opt) =>
      Array.from(categoryStore.values()).filter((c) =>
        opt?.includeDeleted ? true : c.deletedAt === undefined,
      ),
    upsert: async (cat) => {
      categoryStore.set(cat.id, cat);
    },
  };

  const transactions: TransactionRepository = {
    getById: async (id) => txStore.get(id) ?? null,
    findByReference: async (accountId, ref) =>
      Array.from(txStore.values()).find(
        (t) => t.accountId === accountId && t.referenceNumber === ref,
      ) ?? null,
    findBySourceMessageId: async (sourceMessageId) =>
      Array.from(txStore.values()).find((t) => t.sourceMessageId === sourceMessageId) ?? null,
    query: async (_filter: TransactionQueryFilter) => Array.from(txStore.values()),
    upsertWithAudit: async (tx, audit) => {
      txStore.set(tx.id, tx);
      audits.push(audit);
    },
    softDeleteWithAudit: async (id, deletedAt, audit) => {
      const existing = txStore.get(id);
      if (existing !== undefined) {
        txStore.set(id, { ...existing, deletedAt, updatedAt: deletedAt });
        audits.push(audit);
      }
    },
  };

  return { banks, accounts, categories, transactions, audits, clock, ids, categoryStore };
}

describe('Phase 3 Financial Core services', () => {
  it('enforces bank/account separation, rejects unmasked PANs, and respects maxBanks limit', async () => {
    const h = createTestHarness();
    const bankAccountSvc = new BankAccountService({
      banks: h.banks,
      accounts: h.accounts,
      clock: h.clock,
      ids: h.ids,
      getEntitlements: async () => ({
        maxBanks: 1,
        maxMobileDevices: 1,
        advancedReports: false,
        businessFeatures: false,
      }),
    });

    const bank = await bankAccountSvc.createBank({
      nameFa: 'بانک نمونه',
      code: 'SYNTH',
      smsSenders: ['+98 3000 0000'],
    });
    expect(bank.smsSenders).toEqual(['030000000']);

    await expect(
      bankAccountSvc.createBank({ nameFa: 'بانک دوم' }),
    ).rejects.toMatchObject({ code: 'ENTITLEMENT_LIMIT_REACHED' });

    await expect(
      bankAccountSvc.createAccount({
        bankId: bank.id,
        title: 'حساب اصلی',
        type: 'CHECKING',
        currency: 'IRR',
        identifiers: [{ kind: 'MASKED_CARD', maskedValue: '6037-9971-0000-1234' }],
      }),
    ).rejects.toMatchObject({ code: 'UNMASKED_CARD_FORBIDDEN' });

    const account = await bankAccountSvc.createAccount({
      bankId: bank.id,
      title: 'حساب اصلی',
      type: 'CHECKING',
      currency: 'IRR',
      identifiers: [{ kind: 'MASKED_CARD', maskedValue: '6037-****-****-1234', last4: '1234' }],
    });
    expect(account.bankId).toBe(bank.id);
    expect(account.isDisabled).toBe(false);
  });

  it('prevents category cycles and protects system categories from deletion', async () => {
    const h = createTestHarness();
    const catSvc = new CategoryService({
      categories: h.categories,
      clock: h.clock,
      ids: h.ids,
    });

    const root = await catSvc.createCategory({ nameFa: 'خوراک', kind: 'EXPENSE' });
    const child = await catSvc.createCategory({
      nameFa: 'کافه',
      kind: 'EXPENSE',
      parentId: root.id,
    });

    await expect(catSvc.reparentCategory(root.id, child.id)).rejects.toMatchObject({
      code: 'CATEGORY_CYCLE',
    });

    const sysId = h.ids.nextId();
    h.categoryStore.set(sysId, {
      id: sysId,
      nameFa: 'کارمزد بانکی',
      kind: 'FEE',
      isSystem: true,
      sortOrder: 1,
      createdAt: h.clock.nowIso(),
      updatedAt: h.clock.nowIso(),
    });

    await expect(catSvc.softDeleteCategory(sysId)).rejects.toMatchObject({
      code: 'SYSTEM_CATEGORY_PROTECTED',
    });
  });

  it('audits create/update/delete, blocks duplicates, and suppresses deleted SMS reprocessing', async () => {
    const h = createTestHarness();
    const bankSvc = new BankAccountService({ banks: h.banks, accounts: h.accounts, clock: h.clock, ids: h.ids });
    const txSvc = new TransactionService({
      transactions: h.transactions,
      accounts: h.accounts,
      banks: h.banks,
      clock: h.clock,
      ids: h.ids,
    });

    const bank = await bankSvc.createBank({ nameFa: 'بانک نمونه', code: 'SYNTH' });
    const account = await bankSvc.createAccount({
      bankId: bank.id,
      title: 'حساب اول',
      type: 'CHECKING',
      currency: 'IRR',
    });

    const smsMsgId = h.ids.nextId();
    const created = await txSvc.createTransaction({
      accountId: account.id,
      type: 'EXPENSE',
      amount: 50000,
      currency: 'IRT',
      transactionAt: '2026-12-10T09:00:00.000Z',
      receivedAt: '2026-12-10T09:01:00.000Z',
      referenceNumber: 'REF-9001',
      source: 'SMS',
      sourceMessageId: smsMsgId,
    });

    expect(created.normalizedAmountIrr).toBe(500000);
    expect(created.deduplicationKey).toBe('REF:SYNTH:REF-9001');

    // Duplicate SMS blocked
    await expect(
      txSvc.createTransaction({
        accountId: account.id,
        type: 'EXPENSE',
        amount: 50000,
        currency: 'IRT',
        transactionAt: '2026-12-10T09:00:00.000Z',
        source: 'SMS',
        sourceMessageId: smsMsgId,
      }),
    ).rejects.toMatchObject({ code: 'DUPLICATE_TRANSACTION' });

    const updated = await txSvc.updateTransaction(created.id, {
      amount: 60000,
      description: 'اصلاح مبلغ',
      reason: 'User correction',
    });
    expect(updated.normalizedAmountIrr).toBe(600000);

    await txSvc.softDeleteTransaction(created.id, 'Duplicate manual record');

    // Reprocessing the deleted SMS MUST be suppressed and NOT silently reappear!
    await expect(
      txSvc.createTransaction({
        accountId: account.id,
        type: 'EXPENSE',
        amount: 50000,
        currency: 'IRT',
        transactionAt: '2026-12-10T09:00:00.000Z',
        source: 'SMS',
        sourceMessageId: smsMsgId,
      }),
    ).rejects.toBeInstanceOf(DomainRuleError);
    await expect(
      txSvc.createTransaction({
        accountId: account.id,
        type: 'EXPENSE',
        amount: 50000,
        currency: 'IRT',
        transactionAt: '2026-12-10T09:00:00.000Z',
        source: 'SMS',
        sourceMessageId: smsMsgId,
      }),
    ).rejects.toMatchObject({ code: 'DELETED_SMS_SUPPRESSED' });

    expect(h.audits.map((a) => a.action)).toEqual(['CREATE', 'UPDATE', 'DELETE']);
    expect(h.audits[1]?.changedFields).toContain('amount');
  });

  it('pairs internal transfers cleanly without inflating income or expenses and aggregates reports', async () => {
    const h = createTestHarness();
    const bankSvc = new BankAccountService({ banks: h.banks, accounts: h.accounts, clock: h.clock, ids: h.ids });
    const txSvc = new TransactionService({
      transactions: h.transactions,
      accounts: h.accounts,
      banks: h.banks,
      clock: h.clock,
      ids: h.ids,
    });

    const bank = await bankSvc.createBank({ nameFa: 'بانک نمونه', code: 'SYNTH' });
    const accA = await bankSvc.createAccount({ bankId: bank.id, title: 'حساب A', type: 'CHECKING', currency: 'IRR' });
    const accB = await bankSvc.createAccount({ bankId: bank.id, title: 'حساب B', type: 'SAVINGS', currency: 'IRR' });

    await expect(
      txSvc.createInternalTransfer({
        fromAccountId: accA.id,
        toAccountId: accA.id,
        amount: 100000,
        currency: 'IRR',
        transactionAt: '2026-12-11T12:00:00.000Z',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_TRANSFER' });

    const transfer = await txSvc.createInternalTransfer({
      fromAccountId: accA.id,
      toAccountId: accB.id,
      amount: 1000000,
      currency: 'IRR',
      transactionAt: '2026-12-11T12:00:00.000Z',
      referenceNumber: 'TR-1',
    });

    expect(transfer.outgoing.transferGroupId).toBe(transfer.incoming.transferGroupId);

    await txSvc.createTransaction({
      accountId: accA.id,
      type: 'INCOME',
      amount: 3000000,
      currency: 'IRR',
      transactionAt: '2026-11-20T08:00:00.000Z',
      source: 'MANUAL',
    });
    await txSvc.createTransaction({
      accountId: accA.id,
      type: 'EXPENSE',
      amount: 400000,
      currency: 'IRR',
      categoryId: 'cat-food',
      transactionAt: '2026-12-12T08:00:00.000Z',
      source: 'MANUAL',
    });

    const all = await h.transactions.query({});
    const summary = calculateCashFlowIrr(all);
    expect(summary.totalIncomeIrr).toBe(3000000);
    expect(summary.totalExpenseIrr).toBe(400000);
    expect(summary.netCashFlowIrr).toBe(2600000);
    expect(summary.excludedTransferLegCount).toBe(2);

    const monthly = summarizeByMonthIrr(all);
    expect(monthly.map((m) => m.monthKey)).toEqual(['2026-11', '2026-12']);

    const byCat = summarizeByCategoryIrr(all);
    expect(byCat).toHaveLength(2);

    const accOverview = summarizeAccounts([accA, accB], all);
    expect(accOverview[0]?.isVerifiedBankBalance).toBe(false);
  });
});
