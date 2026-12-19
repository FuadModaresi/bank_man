import type { LocalRepositoryRegistry } from '@bank-manager/types';

export type DatabaseEngineKind = 'INDEXED_DB_DEXIE' | 'ANDROID_SQLCIPHER';

export interface DatabaseMigrationSpec {
  readonly version: number;
  readonly name: string;
  readonly description: string;
}

/**
 * Storage adapter contract implemented separately in Phase 4:
 * - Web: Dexie / IndexedDB + Web Crypto API (NO localStorage financial data)
 * - Android: SQLite + SQLCipher + Android Keystore-wrapped random DB key
 */
export interface LocalDatabaseAdapter {
  readonly engine: DatabaseEngineKind;
  readonly schemaVersion: number;
  readonly repositories: LocalRepositoryRegistry;
  initialize(): Promise<void>;
  runInTransaction<T>(work: (repos: LocalRepositoryRegistry) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/**
 * Canonical schema migration log. No fake in-memory database is provided in Phase 1.
 */
export const PLANNED_SCHEMA_MIGRATIONS: readonly DatabaseMigrationSpec[] = [
  {
    version: 1,
    name: 'initial_local_schema',
    description:
      'Creates banks, accounts, transactions, categories, raw_sms_messages, parser_runs, transaction_audits, import_jobs, backup_history, and app_settings tables (Dexie v1; SQLCipher SMS queue v1).',
  },
  {
    version: 2,
    name: 'android_sqlcipher_domain_tables',
    description:
      'Adds full domain ledger tables, foreign-key constraints, and indexes to encrypted Android SQLCipher database plus PRAGMA quick_check integrity probe.',
  },
];
