import Dexie, { type Table } from 'dexie';
import type {
  Account,
  AppSettings,
  BackupHistory,
  Bank,
  Category,
  ImportJob,
  ParserRun,
  RawSmsMessage,
  RecurringTransaction,
  StoredLicenseRecord,
  Transaction,
  TransactionAudit,
} from '@bank-manager/types';
import type { EncryptedFieldEnvelope } from '@bank-manager/security';

export interface StoredCryptoKeyRecord {
  readonly id: 'local-field-key-v1';
  readonly key: CryptoKey;
  readonly createdAt: string;
}

export interface StoredTransactionRecord extends Transaction {
  /** Optional encrypted description envelope replacing plaintext `description` at rest. */
  readonly encryptedDescription?: EncryptedFieldEnvelope;
}

export interface StoredRawSmsRecord extends RawSmsMessage {
  /** Optional encrypted SMS body envelope replacing plaintext `body` at rest. */
  readonly encryptedBody?: EncryptedFieldEnvelope;
}

export interface StoredRecurringTransactionRecord extends RecurringTransaction {
  /** Optional encrypted description envelope replacing plaintext `description` at rest. */
  readonly encryptedDescription?: EncryptedFieldEnvelope;
}

export const BANK_MANAGER_INDEXEDDB_NAME = 'bank_manager_local_v1';
export const CURRENT_DEXIE_SCHEMA_VERSION = 3;

/**
 * Real Dexie/IndexedDB database schema for the web application.
 * ZERO financial data is ever stored in localStorage.
 */
export class BankManagerDexieDb extends Dexie {
  banks!: Table<Bank, string>;
  accounts!: Table<Account, string>;
  transactions!: Table<StoredTransactionRecord, string>;
  categories!: Table<Category, string>;
  rawSmsMessages!: Table<StoredRawSmsRecord, string>;
  parserRuns!: Table<ParserRun, string>;
  transactionAudits!: Table<TransactionAudit, string>;
  importJobs!: Table<ImportJob, string>;
  backupHistory!: Table<BackupHistory, string>;
  appSettings!: Table<AppSettings, string>;
  cryptoKeys!: Table<StoredCryptoKeyRecord, string>;
  licenseRecords!: Table<StoredLicenseRecord, string>;
  recurringTransactions!: Table<StoredRecurringTransactionRecord, string>;

  constructor(databaseName: string = BANK_MANAGER_INDEXEDDB_NAME) {
    super(databaseName);

    this.version(1).stores({
      banks: 'id, isActive, code',
      accounts: 'id, bankId, isDisabled, deletedAt',
      transactions:
        'id, accountId, type, categoryId, transactionAt, source, sourceMessageId, [accountId+referenceNumber], transferGroupId, deletedAt',
      categories: 'id, kind, parentId, isSystem, sortOrder, deletedAt',
      rawSmsMessages: 'id, &contentHash, processingStatus, receivedAt, bankId',
      parserRuns: 'id, messageId, parserId, executedAt',
      transactionAudits: 'id, transactionId, action, occurredAt',
      importJobs: 'id, status, startedAt',
      backupHistory: 'id, direction, status, createdAt',
      appSettings: 'id',
      cryptoKeys: 'id',
    });

    this.version(2).stores({
      licenseRecords: 'id',
    });

    this.version(3).stores({
      recurringTransactions: 'id, accountId, frequency, isActive, nextDueAt, deletedAt',
    });
  }
}
