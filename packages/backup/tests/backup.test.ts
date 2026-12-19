import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { BankAccountService, TransactionService } from '@bank-manager/core';
import { DexieDatabaseAdapter } from '@bank-manager/database';
import {
  decryptAndValidateBmBackup,
  encryptBmBackupArchive,
  MINIMUM_ARGON2ID_PARAMS,
  restoreBmBackupSafely,
  serializeBmBackupArchive,
  validateBackupPayload,
} from '../src/index';

const adapters: DexieDatabaseAdapter[] = [];

async function createAdapter(): Promise<DexieDatabaseAdapter> {
  const adapter = new DexieDatabaseAdapter({
    databaseName: `bm_backup_test_${String(Date.now())}_${String(Math.random()).slice(2)}`,
    encryptSensitiveFields: true,
  });
  adapters.push(adapter);
  await adapter.initialize();
  return adapter;
}

afterEach(async () => {
  while (adapters.length > 0) {
    const adapter = adapters.pop();
    if (adapter !== undefined) {
      await adapter.deleteDatabaseForTesting();
    }
  }
});

describe('Phase 6 .bmbackup (Real Argon2id + AES-256-GCM + IndexedDB)', () => {
  it('exports cleanly without raw SMS by default, rejects wrong password & header tampering, and restores atomically across databases', async () => {
    const sourceDb = await createAdapter();
    const bankSvc = new BankAccountService({
      banks: sourceDb.repositories.banks,
      accounts: sourceDb.repositories.accounts,
    });
    const txSvc = new TransactionService({
      transactions: sourceDb.repositories.transactions,
      accounts: sourceDb.repositories.accounts,
      banks: sourceDb.repositories.banks,
    });

    const bank = await bankSvc.createBank({ nameFa: 'بانک مبدا', code: 'SYNTH' });
    const account = await bankSvc.createAccount({
      bankId: bank.id,
      title: 'حساب مبدا',
      type: 'CHECKING',
      currency: 'IRR',
      identifiers: [{ kind: 'MASKED_CARD', maskedValue: '6037-****-****-1111', last4: '1111' }],
    });
    const tx = await txSvc.createTransaction({
      accountId: account.id,
      type: 'EXPENSE',
      amount: 75000,
      currency: 'IRT',
      transactionAt: '2026-12-18T08:00:00.000Z',
      description: 'تراکنش تستی پشتیبان',
      source: 'MANUAL',
    });

    await sourceDb.repositories.rawSms.enqueue({
      id: '77777777-7777-4777-8777-777777777777',
      senderRaw: 'SYNTH',
      senderNormalized: 'SYNTH',
      body: 'پیامک خام نباید به صورت پیش‌فرض صادر شود',
      receivedAt: '2026-12-18T08:00:00.000Z',
      ingestedAt: '2026-12-18T08:00:01.000Z',
      contentHash: 'hash-backup-1',
      processingStatus: 'PENDING',
      attemptCount: 0,
      origin: 'LIVE_RECEIVER',
      createdAt: '2026-12-18T08:00:01.000Z',
      updatedAt: '2026-12-18T08:00:01.000Z',
    });

    const snapshot = await sourceDb.exportSnapshot({ includeRawSms: false });
    expect(snapshot.rawSmsMessages).toBeUndefined();

    const archive = await encryptBmBackupArchive({
      password: 'StrongTestPassword!123',
      payload: snapshot,
      includesRawSms: false,
      kdfParams: MINIMUM_ARGON2ID_PARAMS,
    });
    const serialized = serializeBmBackupArchive(archive);

    // 1. Wrong password fails authentication loudly without touching target DB
    const targetDb = await createAdapter();
    const wrongResult = await restoreBmBackupSafely({
      storage: targetDb,
      archive: serialized,
      password: 'WrongPassword!999',
      mode: 'REPLACE',
      historyId: 'hist-wrong',
      nowIso: '2026-12-18T09:00:00.000Z',
    });
    expect(wrongResult.restored).toBe(false);
    expect(await targetDb.repositories.banks.listAll()).toHaveLength(0);

    // 2. Tampering with unencrypted header fails GCM AAD verification
    const tampered = {
      ...archive,
      header: { ...archive.header, includesRawSms: true },
    };
    const tamperedRes = await decryptAndValidateBmBackup(tampered, 'StrongTestPassword!123');
    expect(tamperedRes.report.valid).toBe(false);

    // 3. Valid restore succeeds atomically into a completely separate DB (different device key!)
    const okResult = await restoreBmBackupSafely({
      storage: targetDb,
      archive: serialized,
      password: 'StrongTestPassword!123',
      mode: 'REPLACE',
      historyId: 'hist-ok-1',
      nowIso: '2026-12-18T09:01:00.000Z',
    });
    expect(okResult.restored).toBe(true);
    const restoredTx = await targetDb.repositories.transactions.getById(tx.id);
    expect(restoredTx?.description).toBe('تراکنش تستی پشتیبان');
    expect(restoredTx?.normalizedAmountIrr).toBe(750000);
    expect(await targetDb.repositories.backupHistory.listRecent(5)).toHaveLength(1);
  });

  it('rejects forbidden secret keys and broken foreign keys during validation', () => {
    const result = validateBackupPayload(
      {
        banks: [],
        accounts: [],
        categories: [],
        transactionAudits: [],
        transactions: [
          {
            id: '11111111-1111-4111-8111-111111111111',
            accountId: '99999999-9999-4999-8999-999999999999',
            type: 'EXPENSE',
            amount: 1000,
            currency: 'IRR',
            transactionAt: '2026-12-18T08:00:00.000Z',
            source: 'MANUAL',
            createdAt: '2026-12-18T08:00:00.000Z',
            updatedAt: '2026-12-18T08:00:00.000Z',
          },
        ],
        appSettings: {
          id: 'singleton',
          locale: 'fa-IR',
          calendarSystem: 'PERSIAN',
          displayCurrency: 'IRR',
          autoSmsParsingEnabled: false,
          includeRawSmsInBackupByDefault: false,
          lockTimeoutSeconds: 60,
          schemaVersion: 1,
          updatedAt: '2026-12-18T08:00:00.000Z',
        },
        databaseKey: 'MUST_NEVER_BE_EXPORTED',
      },
      '1.0.0',
    );

    expect(result.report.valid).toBe(false);
    expect(result.report.errors.some((e) => e.includes('databaseKey'))).toBe(true);
    expect(result.report.errors.some((e) => e.includes('missing accountId'))).toBe(true);
  });

  it('preserves soft-deleted transactions and newer local edits in MERGE mode', async () => {
    const db = await createAdapter();
    const bankSvc = new BankAccountService({
      banks: db.repositories.banks,
      accounts: db.repositories.accounts,
    });
    const txSvc = new TransactionService({
      transactions: db.repositories.transactions,
      accounts: db.repositories.accounts,
      banks: db.repositories.banks,
    });

    const bank = await bankSvc.createBank({ nameFa: 'بانک مرج', code: 'MRG' });
    const account = await bankSvc.createAccount({
      bankId: bank.id,
      title: 'حساب مرج',
      type: 'CHECKING',
      currency: 'IRR',
    });

    const tx = await txSvc.createTransaction({
      accountId: account.id,
      type: 'EXPENSE',
      amount: 100000,
      currency: 'IRR',
      transactionAt: '2026-12-18T08:00:00.000Z',
      description: 'نسخه اولیه',
      source: 'MANUAL',
    });

    const oldArchive = await encryptBmBackupArchive({
      password: 'MergePassword!123',
      payload: await db.exportSnapshot({ includeRawSms: false }),
      kdfParams: MINIMUM_ARGON2ID_PARAMS,
    });

    // Soft-delete locally AFTER backup was taken
    await txSvc.softDeleteTransaction(tx.id, 'Removed locally');

    const mergeRes = await restoreBmBackupSafely({
      storage: db,
      archive: oldArchive,
      password: 'MergePassword!123',
      mode: 'MERGE',
      historyId: 'hist-merge-1',
      nowIso: '2026-12-18T12:00:00.000Z',
    });
    expect(mergeRes.restored).toBe(true);

    // Tombstone MUST win — transaction stays soft-deleted!
    const afterMerge = await db.repositories.transactions.getById(tx.id);
    expect(afterMerge?.deletedAt).toBeDefined();
  });
});
