import type {
  AccountRepository,
  AppSettingsRepository,
  AuditRepository,
  BackupHistory,
  BackupHistoryRepository,
  BankRepository,
  CategoryRepository,
  ImportJobRepository,
  LocalRepositoryRegistry,
  RawSmsMessage,
  RawSmsRepository,
  RecurringTransaction,
  RecurringTransactionRepository,
  StoredLicenseRecord,
  Transaction,
  TransactionQueryFilter,
  TransactionRepository,
} from '@bank-manager/types';
import type { BmBackupPayload, BackupStorageGateway } from '@bank-manager/backup';
import {
  decryptSensitiveField,
  encryptSensitiveField,
  generateLocalAesGcmKey,
} from '@bank-manager/security';
import type { LocalDatabaseAdapter } from '../adapter';
import {
  BANK_MANAGER_INDEXEDDB_NAME,
  BankManagerDexieDb,
  CURRENT_DEXIE_SCHEMA_VERSION,
  type StoredRawSmsRecord,
  type StoredRecurringTransactionRecord,
  type StoredTransactionRecord,
} from './schema';

export interface DexieAdapterOptions {
  readonly databaseName?: string;
  /**
   * When true (default), encrypts transaction descriptions and raw SMS bodies at rest using
   * a non-extractable Web Crypto AES-256-GCM key stored in IndexedDB `cryptoKeys`.
   */
  readonly encryptSensitiveFields?: boolean;
}

/**
 * Production Dexie/IndexedDB implementation of `LocalDatabaseAdapter`.
 *
 * Guarantees:
 * - Zero `localStorage` usage for financial records.
 * - Transactional writes pairing transactions with immutable audit entries.
 * - Idempotent SMS ingestion enforced by unique `&contentHash` index.
 * - Optional field-level AES-256-GCM encryption via Web Crypto API.
 */
export class DexieDatabaseAdapter implements LocalDatabaseAdapter, BackupStorageGateway {
  readonly engine = 'INDEXED_DB_DEXIE' as const;
  readonly schemaVersion = CURRENT_DEXIE_SCHEMA_VERSION;
  readonly repositories: LocalRepositoryRegistry;

  private readonly db: BankManagerDexieDb;
  private readonly encryptSensitiveFields: boolean;
  private fieldKey: CryptoKey | null = null;

  constructor(options: DexieAdapterOptions = {}) {
    this.db = new BankManagerDexieDb(options.databaseName ?? BANK_MANAGER_INDEXEDDB_NAME);
    this.encryptSensitiveFields = options.encryptSensitiveFields ?? true;
    this.repositories = this.buildRepositories();
  }

  async initialize(): Promise<void> {
    await this.db.open();
    if (this.encryptSensitiveFields) {
      await this.ensureFieldEncryptionKey();
    }
  }

  async runInTransaction<T>(work: (repos: LocalRepositoryRegistry) => Promise<T>): Promise<T> {
    return this.db.transaction(
      'rw',
      [
        this.db.banks,
        this.db.accounts,
        this.db.transactions,
        this.db.categories,
        this.db.rawSmsMessages,
        this.db.parserRuns,
        this.db.transactionAudits,
        this.db.importJobs,
        this.db.backupHistory,
        this.db.appSettings,
        this.db.recurringTransactions,
      ],
      async () => work(this.repositories),
    );
  }

  async close(): Promise<void> {
    this.db.close();
    this.fieldKey = null;
  }

  /**
   * Exposed strictly for safe disposal in automated tests.
   */
  async deleteDatabaseForTesting(): Promise<void> {
    await this.db.delete();
    this.fieldKey = null;
  }

  /**
   * Stores the signed Ed25519 license envelope + pinned public key in IndexedDB
   * so offline verification continues to work with zero network and zero localStorage.
   */
  async getStoredLicense(): Promise<StoredLicenseRecord | null> {
    return (await this.db.licenseRecords.get('current-license-v1')) ?? null;
  }

  async saveStoredLicense(record: StoredLicenseRecord): Promise<void> {
    await this.db.licenseRecords.put(record);
  }

  async clearStoredLicense(): Promise<void> {
    await this.db.licenseRecords.delete('current-license-v1');
  }

  /**
   * Exports decrypted domain records into a portable payload.
   * NEVER exports `cryptoKeys` or any device encryption key.
   */
  async exportSnapshot(options: { readonly includeRawSms: boolean }): Promise<BmBackupPayload> {
    const [banks, accounts, storedTxs, categories, transactionAudits, appSettings, storedSms] =
      await Promise.all([
        this.db.banks.toArray(),
        this.db.accounts.toArray(),
        this.db.transactions.toArray(),
        this.db.categories.toArray(),
        this.db.transactionAudits.toArray(),
        this.db.appSettings.get('singleton'),
        options.includeRawSms ? this.db.rawSmsMessages.toArray() : Promise.resolve([]),
      ]);

    const transactions = await Promise.all(storedTxs.map((t) => this.decodeTransaction(t)));
    const rawSmsMessages = options.includeRawSms
      ? await Promise.all(storedSms.map((m) => this.decodeRawSms(m)))
      : undefined;

    return {
      banks,
      accounts,
      transactions,
      categories,
      transactionAudits,
      appSettings: appSettings ?? {
        id: 'singleton',
        locale: 'fa-IR',
        calendarSystem: 'PERSIAN',
        displayCurrency: 'IRR',
        autoSmsParsingEnabled: false,
        includeRawSmsInBackupByDefault: false,
        lockTimeoutSeconds: 300,
        schemaVersion: this.schemaVersion,
        updatedAt: new Date().toISOString(),
      },
      ...(rawSmsMessages !== undefined ? { rawSmsMessages } : {}),
    };
  }

  /**
   * Atomically replaces all domain tables inside a single Dexie `rw` transaction.
   * If any write fails, IndexedDB rolls back the entire database to its prior state.
   */
  async replaceAllAtomically(
    payload: BmBackupPayload,
    historyEntry: BackupHistory,
  ): Promise<void> {
    const encodedTxs = await Promise.all(payload.transactions.map((t) => this.encodeTransaction(t)));
    const encodedSms =
      payload.rawSmsMessages !== undefined
        ? await Promise.all(payload.rawSmsMessages.map((m) => this.encodeRawSms(m)))
        : [];

    await this.db.transaction(
      'rw',
      [
        this.db.banks,
        this.db.accounts,
        this.db.transactions,
        this.db.categories,
        this.db.transactionAudits,
        this.db.rawSmsMessages,
        this.db.appSettings,
        this.db.backupHistory,
      ],
      async () => {
        await Promise.all([
          this.db.banks.clear(),
          this.db.accounts.clear(),
          this.db.transactions.clear(),
          this.db.categories.clear(),
          this.db.transactionAudits.clear(),
          this.db.rawSmsMessages.clear(),
        ]);

        await this.db.banks.bulkPut(payload.banks);
        await this.db.accounts.bulkPut(payload.accounts);
        await this.db.categories.bulkPut(payload.categories);
        await this.db.transactions.bulkPut(encodedTxs);
        await this.db.transactionAudits.bulkPut(payload.transactionAudits);
        if (encodedSms.length > 0) {
          await this.db.rawSmsMessages.bulkPut(encodedSms);
        }
        await this.db.appSettings.put(payload.appSettings);
        await this.db.backupHistory.put(historyEntry);
      },
    );
  }

  /**
   * Merges validated backup data atomically by UUID:
   * - Keeps newer local records (`local.updatedAt >= incoming.updatedAt`).
   * - Never resurrects locally soft-deleted transactions (`deletedAt` tombstone wins).
   */
  async mergeAtomically(
    payload: BmBackupPayload,
    historyEntry: BackupHistory,
  ): Promise<void> {
    const txsToPut: StoredTransactionRecord[] = [];
    for (const incoming of payload.transactions) {
      const local = await this.db.transactions.get(incoming.id);
      if (local === undefined) {
        txsToPut.push(await this.encodeTransaction(incoming));
        continue;
      }
      if (local.deletedAt !== undefined) {
        continue;
      }
      if (incoming.updatedAt > local.updatedAt) {
        txsToPut.push(await this.encodeTransaction(incoming));
      }
    }

    const encodedSms =
      payload.rawSmsMessages !== undefined
        ? await Promise.all(payload.rawSmsMessages.map((m) => this.encodeRawSms(m)))
        : [];

    await this.db.transaction(
      'rw',
      [
        this.db.banks,
        this.db.accounts,
        this.db.transactions,
        this.db.categories,
        this.db.transactionAudits,
        this.db.rawSmsMessages,
        this.db.backupHistory,
      ],
      async () => {
        for (const bank of payload.banks) {
          const local = await this.db.banks.get(bank.id);
          if (local === undefined || bank.updatedAt > local.updatedAt) {
            await this.db.banks.put(bank);
          }
        }
        for (const account of payload.accounts) {
          const local = await this.db.accounts.get(account.id);
          if (local === undefined || (local.deletedAt === undefined && account.updatedAt > local.updatedAt)) {
            await this.db.accounts.put(account);
          }
        }
        for (const category of payload.categories) {
          const local = await this.db.categories.get(category.id);
          if (local === undefined || (local.deletedAt === undefined && category.updatedAt > local.updatedAt)) {
            await this.db.categories.put(category);
          }
        }
        if (txsToPut.length > 0) {
          await this.db.transactions.bulkPut(txsToPut);
        }
        for (const audit of payload.transactionAudits) {
          const local = await this.db.transactionAudits.get(audit.id);
          if (local === undefined) {
            await this.db.transactionAudits.put(audit);
          }
        }
        for (const sms of encodedSms) {
          const existing = await this.db.rawSmsMessages.where('contentHash').equals(sms.contentHash).first();
          if (existing === undefined) {
            await this.db.rawSmsMessages.put(sms);
          }
        }
        await this.db.backupHistory.put(historyEntry);
      },
    );
  }

  private async ensureFieldEncryptionKey(): Promise<CryptoKey> {
    if (this.fieldKey !== null) {
      return this.fieldKey;
    }

    const existing = await this.db.cryptoKeys.get('local-field-key-v1');
    if (existing !== undefined) {
      this.fieldKey = existing.key;
      return existing.key;
    }

    const generated = await generateLocalAesGcmKey(false);
    await this.db.cryptoKeys.put({
      id: 'local-field-key-v1',
      key: generated,
      createdAt: new Date().toISOString(),
    });
    this.fieldKey = generated;
    return generated;
  }

  private async encodeTransaction(tx: Transaction): Promise<StoredTransactionRecord> {
    if (!this.encryptSensitiveFields || tx.description === undefined || tx.description.length === 0) {
      return tx;
    }
    const key = await this.ensureFieldEncryptionKey();
    const encryptedDescription = await encryptSensitiveField(key, tx.description, `tx:${tx.id}`);
    const { description: _plain, ...withoutPlain } = tx;
    return {
      ...withoutPlain,
      encryptedDescription,
    };
  }

  private async decodeTransaction(record: StoredTransactionRecord): Promise<Transaction> {
    const { encryptedDescription, ...base } = record;
    if (encryptedDescription === undefined) {
      return base;
    }
    const key = await this.ensureFieldEncryptionKey();
    const description = await decryptSensitiveField(key, encryptedDescription, `tx:${base.id}`);
    return {
      ...base,
      description,
    };
  }

  private async encodeRawSms(msg: RawSmsMessage): Promise<StoredRawSmsRecord> {
    if (!this.encryptSensitiveFields) {
      return msg;
    }
    const key = await this.ensureFieldEncryptionKey();
    const encryptedBody = await encryptSensitiveField(key, msg.body, `sms:${msg.id}`);
    return {
      ...msg,
      body: '',
      encryptedBody,
    };
  }

  private async decodeRawSms(record: StoredRawSmsRecord): Promise<RawSmsMessage> {
    const { encryptedBody, ...base } = record;
    if (encryptedBody === undefined) {
      return base;
    }
    const key = await this.ensureFieldEncryptionKey();
    const body = await decryptSensitiveField(key, encryptedBody, `sms:${base.id}`);
    return {
      ...base,
      body,
    };
  }

  private async encodeRecurring(
    rule: RecurringTransaction,
  ): Promise<StoredRecurringTransactionRecord> {
    if (!this.encryptSensitiveFields || rule.description === undefined || rule.description.length === 0) {
      return rule;
    }
    const key = await this.ensureFieldEncryptionKey();
    const encryptedDescription = await encryptSensitiveField(key, rule.description, `rec:${rule.id}`);
    const { description: _plain, ...withoutPlain } = rule;
    return {
      ...withoutPlain,
      encryptedDescription,
    };
  }

  private async decodeRecurring(
    record: StoredRecurringTransactionRecord,
  ): Promise<RecurringTransaction> {
    const { encryptedDescription, ...base } = record;
    if (encryptedDescription === undefined) {
      return base;
    }
    const key = await this.ensureFieldEncryptionKey();
    const description = await decryptSensitiveField(key, encryptedDescription, `rec:${base.id}`);
    return {
      ...base,
      description,
    };
  }

  private buildRepositories(): LocalRepositoryRegistry {
    const db = this.db;

    const banks: BankRepository = {
      getById: async (id) => (await db.banks.get(id)) ?? null,
      listAll: async (opt) => {
        const all = await db.banks.toArray();
        return opt?.activeOnly ? all.filter((b) => b.isActive) : all;
      },
      upsert: async (bank) => {
        await db.banks.put(bank);
      },
    };

    const accounts: AccountRepository = {
      getById: async (id) => (await db.accounts.get(id)) ?? null,
      listByBank: async (bankId) => db.accounts.where('bankId').equals(bankId).toArray(),
      listAll: async (opt) => {
        const all = await db.accounts.toArray();
        return all.filter((acc) => {
          if (!opt?.includeDeleted && acc.deletedAt !== undefined) return false;
          if (!opt?.includeDisabled && acc.isDisabled) return false;
          return true;
        });
      },
      upsert: async (account) => {
        await db.accounts.put(account);
      },
      softDelete: async (id, deletedAt) => {
        await db.accounts.update(id, { deletedAt, updatedAt: deletedAt });
      },
    };

    const transactions: TransactionRepository = {
      getById: async (id) => {
        const found = await db.transactions.get(id);
        return found !== undefined ? this.decodeTransaction(found) : null;
      },
      findByReference: async (accountId, referenceNumber) => {
        const found = await db.transactions
          .where('[accountId+referenceNumber]')
          .equals([accountId, referenceNumber])
          .first();
        return found !== undefined ? this.decodeTransaction(found) : null;
      },
      findBySourceMessageId: async (sourceMessageId) => {
        const found = await db.transactions
          .where('sourceMessageId')
          .equals(sourceMessageId)
          .first();
        return found !== undefined ? this.decodeTransaction(found) : null;
      },
      query: async (filter: TransactionQueryFilter) => {
        const all = await db.transactions.toArray();
        const bankAccountIds =
          filter.bankId !== undefined
            ? new Set(
                (await db.accounts.where('bankId').equals(filter.bankId).toArray()).map((a) => a.id),
              )
            : null;

        const filtered: Transaction[] = [];
        for (const rec of all) {
          if (!filter.includeDeleted && rec.deletedAt !== undefined) continue;
          if (filter.accountId !== undefined && rec.accountId !== filter.accountId) continue;
          if (bankAccountIds !== null && !bankAccountIds.has(rec.accountId)) continue;
          if (filter.categoryId !== undefined && rec.categoryId !== filter.categoryId) continue;
          if (filter.type !== undefined && rec.type !== filter.type) continue;
          if (filter.source !== undefined && rec.source !== filter.source) continue;
          if (filter.fromDate !== undefined && rec.transactionAt < filter.fromDate) continue;
          if (filter.toDate !== undefined && rec.transactionAt > filter.toDate) continue;

          const decoded = await this.decodeTransaction(rec);
          if (filter.searchText !== undefined && filter.searchText.trim().length > 0) {
            const needle = filter.searchText.trim().toLowerCase();
            const descMatch = (decoded.description ?? '').toLowerCase().includes(needle);
            const refMatch = (decoded.referenceNumber ?? '').toLowerCase().includes(needle);
            if (!descMatch && !refMatch) continue;
          }
          filtered.push(decoded);
        }

        filtered.sort((a, b) => b.transactionAt.localeCompare(a.transactionAt));
        const offset = filter.offset ?? 0;
        const limit = filter.limit ?? filtered.length;
        return filtered.slice(offset, offset + limit);
      },
      upsertWithAudit: async (transaction, audit) => {
        const encoded = await this.encodeTransaction(transaction);
        await db.transaction('rw', [db.transactions, db.transactionAudits], async () => {
          await db.transactions.put(encoded);
          await db.transactionAudits.put(audit);
        });
      },
      softDeleteWithAudit: async (id, deletedAt, audit) => {
        await db.transaction('rw', [db.transactions, db.transactionAudits], async () => {
          await db.transactions.update(id, { deletedAt, updatedAt: deletedAt });
          await db.transactionAudits.put(audit);
        });
      },
    };

    const categories: CategoryRepository = {
      getById: async (id) => (await db.categories.get(id)) ?? null,
      listAll: async (opt) => {
        const all = await db.categories.orderBy('sortOrder').toArray();
        return opt?.includeDeleted ? all : all.filter((c) => c.deletedAt === undefined);
      },
      upsert: async (category) => {
        await db.categories.put(category);
      },
    };

    const rawSms: RawSmsRepository = {
      getById: async (id) => {
        const found = await db.rawSmsMessages.get(id);
        return found !== undefined ? this.decodeRawSms(found) : null;
      },
      findByContentHash: async (contentHash) => {
        const found = await db.rawSmsMessages.where('contentHash').equals(contentHash).first();
        return found !== undefined ? this.decodeRawSms(found) : null;
      },
      listByStatus: async (status, limit = 100) => {
        const recs = await db.rawSmsMessages
          .where('processingStatus')
          .equals(status)
          .limit(limit)
          .toArray();
        return Promise.all(recs.map((r) => this.decodeRawSms(r)));
      },
      enqueue: async (message) => {
        const encoded = await this.encodeRawSms(message);
        await db.rawSmsMessages.put(encoded);
      },
      recordParserRun: async (run, nextStatus) => {
        await db.transaction('rw', [db.parserRuns, db.rawSmsMessages], async () => {
          await db.parserRuns.put(run);
          const existing = await db.rawSmsMessages.get(run.messageId);
          if (existing !== undefined) {
            await db.rawSmsMessages.update(run.messageId, {
              processingStatus: nextStatus,
              attemptCount: existing.attemptCount + 1,
              lastParserRunId: run.id,
              updatedAt: run.executedAt,
            });
          }
        });
      },
    };

    const audits: AuditRepository = {
      listByTransaction: async (transactionId) =>
        db.transactionAudits.where('transactionId').equals(transactionId).sortBy('occurredAt'),
      append: async (entry) => {
        await db.transactionAudits.put(entry);
      },
    };

    const importJobs: ImportJobRepository = {
      getById: async (id) => (await db.importJobs.get(id)) ?? null,
      listRecent: async (limit = 20) =>
        db.importJobs.orderBy('startedAt').reverse().limit(limit).toArray(),
      upsert: async (job) => {
        await db.importJobs.put(job);
      },
    };

    const backupHistory: BackupHistoryRepository = {
      listRecent: async (limit = 20) =>
        db.backupHistory.orderBy('createdAt').reverse().limit(limit).toArray(),
      append: async (entry) => {
        await db.backupHistory.put(entry);
      },
    };

    const settings: AppSettingsRepository = {
      get: async () => (await db.appSettings.get('singleton')) ?? null,
      save: async (value) => {
        await db.appSettings.put(value);
      },
    };

    const recurringTransactions: RecurringTransactionRepository = {
      getById: async (id) => {
        const found = await db.recurringTransactions.get(id);
        return found !== undefined ? this.decodeRecurring(found) : null;
      },
      listAll: async (opt) => {
        const all = await db.recurringTransactions.toArray();
        const filtered = opt?.includeDeleted ? all : all.filter((r) => r.deletedAt === undefined);
        const decoded = await Promise.all(filtered.map((r) => this.decodeRecurring(r)));
        decoded.sort((a, b) => a.nextDueAt.localeCompare(b.nextDueAt));
        return decoded;
      },
      upsert: async (rule) => {
        const encoded = await this.encodeRecurring(rule);
        await db.recurringTransactions.put(encoded);
      },
      softDelete: async (id, deletedAt) => {
        await db.recurringTransactions.update(id, { deletedAt, isActive: false, updatedAt: deletedAt });
      },
    };

    return {
      banks,
      accounts,
      transactions,
      categories,
      rawSms,
      audits,
      importJobs,
      backupHistory,
      settings,
      recurringTransactions,
    };
  }
}
