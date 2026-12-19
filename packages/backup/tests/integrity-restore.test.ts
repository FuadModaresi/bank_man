import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BankAccountService,
  calculateCashFlowIrr,
  CategoryService,
  evaluateLicenseAccess,
  TransactionService,
} from '@bank-manager/core';
import { DexieDatabaseAdapter } from '@bank-manager/database';
import { WebCryptoEd25519LicenseVerifier } from '@bank-manager/security';
import type { PinnedLicensePublicKey, SignedLicensePayload } from '@bank-manager/types';
import {
  encryptBmBackupArchive,
  MINIMUM_ARGON2ID_PARAMS,
  restoreBmBackupSafely,
  serializeBmBackupArchive,
} from '../src/index';

const adapters: DexieDatabaseAdapter[] = [];

async function createIsolatedDb(): Promise<DexieDatabaseAdapter> {
  const adapter = new DexieDatabaseAdapter({
    databaseName: `bm_phase9_integrity_${String(Date.now())}_${String(Math.random()).slice(2)}`,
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

describe('Phase 9 integrity, restore safety & offline read-access guarantees', () => {
  it('preserves exact integer cash flow totals across backup/restore with paired transfers, refund, and fee separation', async () => {
    const source = await createIsolatedDb();
    const bankSvc = new BankAccountService({
      banks: source.repositories.banks,
      accounts: source.repositories.accounts,
    });
    const catSvc = new CategoryService({ categories: source.repositories.categories });
    const txSvc = new TransactionService({
      transactions: source.repositories.transactions,
      accounts: source.repositories.accounts,
      banks: source.repositories.banks,
    });

    const bank = await bankSvc.createBank({ nameFa: 'بانک تستی یکپارچگی', code: 'INTG' });
    const a1 = await bankSvc.createAccount({
      bankId: bank.id,
      title: 'حساب اصلی',
      type: 'CHECKING',
      currency: 'IRR',
      identifiers: [{ kind: 'MASKED_CARD', maskedValue: '6037-****-****-0001', last4: '0001' }],
    });
    const a2 = await bankSvc.createAccount({
      bankId: bank.id,
      title: 'حساب پس‌انداز',
      type: 'SAVINGS',
      currency: 'IRR',
      identifiers: [],
    });

    const salaryCat = await catSvc.createCategory({ nameFa: 'حقوق', kind: 'INCOME' });

    await txSvc.createTransaction({
      accountId: a1.id,
      type: 'INCOME',
      amount: 10000000,
      currency: 'IRR',
      categoryId: salaryCat.id,
      transactionAt: '2026-11-01T09:00:00.000Z',
      source: 'MANUAL',
      description: 'واریز حقوق',
    });
    await txSvc.createTransaction({
      accountId: a1.id,
      type: 'REFUND',
      amount: 500000,
      currency: 'IRR',
      transactionAt: '2026-11-02T10:00:00.000Z',
      source: 'MANUAL',
      description: 'برگشت وجه خرید',
    });
    await txSvc.createTransaction({
      accountId: a1.id,
      type: 'EXPENSE',
      amount: 200000,
      currency: 'IRT', // 2,000,000 IRR
      transactionAt: '2026-11-03T11:00:00.000Z',
      source: 'MANUAL',
      description: 'خرید فروشگاه',
    });
    await txSvc.createTransaction({
      accountId: a1.id,
      type: 'FEE',
      amount: 6000,
      currency: 'IRR',
      transactionAt: '2026-11-03T11:01:00.000Z',
      source: 'MANUAL',
      description: 'کارمزد انتقال',
    });
    await txSvc.createInternalTransfer({
      fromAccountId: a1.id,
      toAccountId: a2.id,
      amount: 3000000,
      currency: 'IRR',
      transactionAt: '2026-11-04T12:00:00.000Z',
      description: 'انتقال به پس‌انداز',
    });

    const beforeTxs = await source.repositories.transactions.query({ includeDeleted: false });
    const beforeFlow = calculateCashFlowIrr(beforeTxs);
    expect(beforeFlow.totalIncomeIrr).toBe(10000000);
    expect(beforeFlow.totalRefundIrr).toBe(500000);
    expect(beforeFlow.totalExpenseIrr).toBe(2000000);
    expect(beforeFlow.totalFeeIrr).toBe(6000);
    expect(beforeFlow.excludedTransferLegCount).toBe(2);
    expect(beforeFlow.netCashFlowIrr).toBe(8494000);

    const snapshot = await source.exportSnapshot({ includeRawSms: false });
    const archive = await encryptBmBackupArchive({
      password: 'IntegrityTestPassword#9',
      payload: snapshot,
      includesRawSms: false,
      kdfParams: MINIMUM_ARGON2ID_PARAMS,
    });
    const serialized = serializeBmBackupArchive(archive);

    const dest = await createIsolatedDb();
    const restoreRes = await restoreBmBackupSafely({
      storage: dest,
      archive: serialized,
      password: 'IntegrityTestPassword#9',
      mode: 'REPLACE',
      historyId: 'hist-phase9-ok',
      nowIso: '2026-12-18T12:00:00.000Z',
    });
    expect(restoreRes.restored).toBe(true);

    const afterTxs = await dest.repositories.transactions.query({ includeDeleted: false });
    const afterFlow = calculateCashFlowIrr(afterTxs);
    expect(afterFlow).toEqual(beforeFlow);

    // Ensure no crypto keys were leaked into exported snapshot
    expect('cryptoKeys' in snapshot).toBe(false);
  });

  it('prevents tombstone resurrection on MERGE and leaves target DB untouched on corrupted restore', async () => {
    const db = await createIsolatedDb();
    const bankSvc = new BankAccountService({
      banks: db.repositories.banks,
      accounts: db.repositories.accounts,
    });
    const txSvc = new TransactionService({
      transactions: db.repositories.transactions,
      accounts: db.repositories.accounts,
      banks: db.repositories.banks,
    });

    const bank = await bankSvc.createBank({ nameFa: 'بانک پایداری', code: 'STBL' });
    const account = await bankSvc.createAccount({
      bankId: bank.id,
      title: 'حساب اصلی',
      type: 'CHECKING',
      currency: 'IRR',
      identifiers: [],
    });
    const tx = await txSvc.createTransaction({
      accountId: account.id,
      type: 'EXPENSE',
      amount: 120000,
      currency: 'IRR',
      transactionAt: '2026-11-10T08:00:00.000Z',
      source: 'MANUAL',
      description: 'نسخه قبل از حذف',
    });

    // Take backup BEFORE soft-deletion
    const preDeleteSnapshot = await db.exportSnapshot({ includeRawSms: false });
    const preDeleteArchive = serializeBmBackupArchive(
      await encryptBmBackupArchive({
        password: 'MergeTestPassword#9',
        payload: preDeleteSnapshot,
        includesRawSms: false,
        kdfParams: MINIMUM_ARGON2ID_PARAMS,
      }),
    );

    // Now soft-delete the transaction locally
    await txSvc.softDeleteTransaction(tx.id, 'کاربر این تراکنش را حذف کرده است');

    // MERGE with the older backup MUST NOT resurrect the deleted transaction
    const mergeRes = await restoreBmBackupSafely({
      storage: db,
      archive: preDeleteArchive,
      password: 'MergeTestPassword#9',
      mode: 'MERGE',
      historyId: 'hist-merge-tombstone',
      nowIso: '2026-12-18T12:00:00.000Z',
    });
    expect(mergeRes.restored).toBe(true);

    const activeAfterMerge = await db.repositories.transactions.query({ includeDeleted: false });
    expect(activeAfterMerge).toHaveLength(0);

    // Corrupted/tampered archive MUST fail loudly without clearing existing banks/accounts
    const corruptedJson = JSON.stringify({
      ...JSON.parse(preDeleteArchive),
      ciphertextBase64: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    });
    const badRes = await restoreBmBackupSafely({
      storage: db,
      archive: corruptedJson,
      password: 'MergeTestPassword#9',
      mode: 'REPLACE',
      historyId: 'hist-corrupt',
      nowIso: '2026-12-18T12:00:00.000Z',
    });
    expect(badRes.restored).toBe(false);
    expect(await db.repositories.banks.listAll()).toHaveLength(1);
    expect(await db.repositories.accounts.listAll({ includeDisabled: true })).toHaveLength(1);
  });

  it('keeps local IndexedDB financial records readable and exportable after cached Ed25519 license expires', async () => {
    const db = await createIsolatedDb();
    const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
    const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
    const pinnedPublicKey: PinnedLicensePublicKey = {
      keyId: 'bm-phase9-key-1',
      algorithm: 'Ed25519',
      publicKeySpkiBase64: btoa(String.fromCharCode(...spki)),
      ephemeralDevKey: true,
    };

    const expiredPayload: SignedLicensePayload = {
      licenseId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      accountId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      tier: 'PRO',
      entitlements: {
        maxBanks: null,
        maxMobileDevices: 3,
        advancedReports: true,
        businessFeatures: false,
      },
      issuedAt: '2024-01-01T00:00:00.000Z',
      expiresAt: '2025-01-01T00:00:00.000Z',
      signatureAlgorithm: 'Ed25519',
      keyId: pinnedPublicKey.keyId,
    };
    const payloadJson = JSON.stringify(expiredPayload);
    const sigBytes = new Uint8Array(
      await crypto.subtle.sign({ name: 'Ed25519' }, pair.privateKey, new TextEncoder().encode(payloadJson)),
    );

    await db.saveStoredLicense({
      id: 'current-license-v1',
      envelope: {
        payloadJson,
        signatureBase64: btoa(String.fromCharCode(...sigBytes)),
      },
      pinnedPublicKey,
      cachedAt: '2025-01-02T00:00:00.000Z',
    });

    const cached = await db.getStoredLicense();
    expect(cached).not.toBeNull();
    const verifier = new WebCryptoEd25519LicenseVerifier(cached!.pinnedPublicKey);
    const verified = await verifier.verify(cached!.envelope, '2026-12-18T12:00:00.000Z');
    const access = evaluateLicenseAccess(verified);

    expect(access.status).toBe('EXPIRED_READ_ACCESS_PRESERVED');
    expect(access.canReadLocalData).toBe(true);
    expect(access.canExportBackup).toBe(true);

    // Confirm snapshot export still succeeds while license is expired
    const exportAfterExpiry = await db.exportSnapshot({ includeRawSms: false });
    expect(exportAfterExpiry.appSettings.id).toBe('singleton');
  });
});
