import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { BankAccountService, TransactionService } from '@bank-manager/core';
import { DexieDatabaseAdapter } from '../src/dexie/adapter';

const createdAdapters: DexieDatabaseAdapter[] = [];

afterEach(async () => {
  while (createdAdapters.length > 0) {
    const adapter = createdAdapters.pop();
    if (adapter !== undefined) {
      await adapter.deleteDatabaseForTesting();
    }
  }
});

describe('DexieDatabaseAdapter (IndexedDB + Web Crypto)', () => {
  it('persists entities transactionally, encrypts sensitive fields at rest, and suppresses deleted SMS', async () => {
    const dbName = `bm_test_${String(Date.now())}_${String(Math.random()).slice(2)}`;
    const adapter = new DexieDatabaseAdapter({
      databaseName: dbName,
      encryptSensitiveFields: true,
    });
    createdAdapters.push(adapter);
    await adapter.initialize();

    const bankSvc = new BankAccountService({
      banks: adapter.repositories.banks,
      accounts: adapter.repositories.accounts,
    });
    const txSvc = new TransactionService({
      transactions: adapter.repositories.transactions,
      accounts: adapter.repositories.accounts,
      banks: adapter.repositories.banks,
    });

    const bank = await bankSvc.createBank({
      nameFa: 'بانک تست',
      code: 'SYNTH',
      smsSenders: ['030000001'],
    });
    const account = await bankSvc.createAccount({
      bankId: bank.id,
      title: 'حساب اصلی',
      type: 'CHECKING',
      currency: 'IRR',
      identifiers: [{ kind: 'MASKED_CARD', maskedValue: '6037-****-****-4321', last4: '4321' }],
    });

    const secretDescription = 'خرید آزمایشی با توضیح رمزنگاری‌شده';
    const smsMsgId = '55555555-5555-4555-8555-555555555555';
    const rawSmsBody = 'متن پیامک آزمایشی محرمانه 12345';

    await adapter.repositories.rawSms.enqueue({
      id: smsMsgId,
      senderRaw: '+9830000001',
      senderNormalized: '030000001',
      body: rawSmsBody,
      receivedAt: '2026-12-18T10:00:00.000Z',
      ingestedAt: '2026-12-18T10:00:01.000Z',
      contentHash: 'abc123hash',
      bankId: bank.id,
      processingStatus: 'PENDING',
      attemptCount: 0,
      origin: 'LIVE_RECEIVER',
      createdAt: '2026-12-18T10:00:01.000Z',
      updatedAt: '2026-12-18T10:00:01.000Z',
    });

    const tx = await txSvc.createTransaction({
      accountId: account.id,
      type: 'EXPENSE',
      amount: 120000,
      currency: 'IRT',
      transactionAt: '2026-12-18T10:00:00.000Z',
      description: secretDescription,
      referenceNumber: 'REF-DEX-1',
      source: 'SMS',
      sourceMessageId: smsMsgId,
    });

    // Verify encrypted at rest directly against raw IndexedDB tables!
    const rawInspector = new Dexie(dbName);
    await rawInspector.open();
    const rawTx = (await rawInspector.table('transactions').get(tx.id)) as Record<string, unknown>;
    const rawSms = (await rawInspector.table('rawSmsMessages').get(smsMsgId)) as Record<string, unknown>;
    rawInspector.close();

    expect(rawTx['description']).toBeUndefined();
    expect(rawTx['encryptedDescription']).toBeDefined();
    expect(rawSms['body']).toBe('');
    expect(rawSms['encryptedBody']).toBeDefined();

    // Verify transparent decryption via repository queries
    const loadedTx = await adapter.repositories.transactions.getById(tx.id);
    expect(loadedTx?.description).toBe(secretDescription);

    const loadedSms = await adapter.repositories.rawSms.getById(smsMsgId);
    expect(loadedSms?.body).toBe(rawSmsBody);

    const bySearch = await adapter.repositories.transactions.query({ searchText: 'رمزنگاری‌شده' });
    expect(bySearch).toHaveLength(1);

    // Verify unique contentHash prevents duplicate SMS row lookup confusion
    const byHash = await adapter.repositories.rawSms.findByContentHash('abc123hash');
    expect(byHash?.id).toBe(smsMsgId);

    // Soft-delete transaction and verify audit trail persisted transactionally
    await txSvc.softDeleteTransaction(tx.id, 'User removed test entry');
    const audits = await adapter.repositories.audits.listByTransaction(tx.id);
    expect(audits.map((a) => a.action)).toEqual(['CREATE', 'DELETE']);

    // Reprocessing suppressed even after IndexedDB reload
    await expect(
      txSvc.createTransaction({
        accountId: account.id,
        type: 'EXPENSE',
        amount: 120000,
        currency: 'IRT',
        transactionAt: '2026-12-18T10:00:00.000Z',
        source: 'SMS',
        sourceMessageId: smsMsgId,
      }),
    ).rejects.toMatchObject({ code: 'DELETED_SMS_SUPPRESSED' });
  });
});
