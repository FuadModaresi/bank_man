import type {
  AppSettings,
  BackupHistory,
  EntityId,
} from '@bank-manager/types';
import { decryptAndValidateBmBackup, type BmBackupArchive } from './archive';
import type { BackupRestoreMode, BackupValidationReport, BmBackupPayload } from './format';
import type { BackupKeyDerivationProvider } from '@bank-manager/security';

/**
 * Storage contract required to perform atomic staged `.bmbackup` export/restore.
 * Implemented directly on `DexieDatabaseAdapter` in `@bank-manager/database`.
 */
export interface BackupStorageGateway {
  exportSnapshot(options: { readonly includeRawSms: boolean }): Promise<BmBackupPayload>;
  replaceAllAtomically(payload: BmBackupPayload, historyEntry: BackupHistory): Promise<void>;
  mergeAtomically(payload: BmBackupPayload, historyEntry: BackupHistory): Promise<void>;
}

export interface RestoreExecutionResult {
  readonly restored: boolean;
  readonly mode: BackupRestoreMode;
  readonly report: BackupValidationReport;
}

/**
 * Validates and decrypts the ENTIRE archive into staging memory FIRST.
 * Active database tables are NEVER modified or cleared if validation fails.
 */
export async function restoreBmBackupSafely(params: {
  readonly storage: BackupStorageGateway;
  readonly archive: string | BmBackupArchive;
  readonly password: string;
  readonly mode: BackupRestoreMode;
  readonly historyId: EntityId;
  readonly nowIso: string;
  readonly kdfProvider?: BackupKeyDerivationProvider;
}): Promise<RestoreExecutionResult> {
  const result = await decryptAndValidateBmBackup(
    params.archive,
    params.password,
    params.kdfProvider,
  );

  if (!result.report.valid || result.payload === undefined || result.header === undefined) {
    return {
      restored: false,
      mode: params.mode,
      report: result.report,
    };
  }

  const historyEntry: BackupHistory = {
    id: params.historyId,
    formatVersion: result.header.formatVersion,
    direction: params.mode === 'REPLACE' ? 'IMPORT_REPLACE' : 'IMPORT_MERGE',
    status: 'RESTORED',
    includesRawSms: result.header.includesRawSms,
    recordCounts: {
      banks: result.payload.banks.length,
      accounts: result.payload.accounts.length,
      transactions: result.payload.transactions.length,
      categories: result.payload.categories.length,
      audits: result.payload.transactionAudits.length,
      rawSms: result.payload.rawSmsMessages?.length ?? 0,
    },
    createdAt: params.nowIso,
  };

  if (params.mode === 'REPLACE') {
    await params.storage.replaceAllAtomically(result.payload, historyEntry);
  } else {
    await params.storage.mergeAtomically(result.payload, historyEntry);
  }

  return {
    restored: true,
    mode: params.mode,
    report: result.report,
  };
}

export function createDefaultAppSettings(updatedAt: string): AppSettings {
  return {
    id: 'singleton',
    locale: 'fa-IR',
    calendarSystem: 'PERSIAN',
    displayCurrency: 'IRR',
    autoSmsParsingEnabled: false,
    includeRawSmsInBackupByDefault: false,
    lockTimeoutSeconds: 300,
    schemaVersion: 1,
    updatedAt,
  };
}
