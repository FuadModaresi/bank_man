import type {
  Account,
  AppSettings,
  Bank,
  Category,
  IsoTimestamp,
  RawSmsMessage,
  Transaction,
  TransactionAudit,
} from '@bank-manager/types';

export const BMBACKUP_FORMAT_ID = 'bmbackup';
export const BMBACKUP_FORMAT_VERSION = '1.0.0';
export const BMBACKUP_FILE_EXTENSION = '.bmbackup';

export type BackupRestoreMode = 'REPLACE' | 'MERGE';

export interface Argon2idParameters {
  readonly algorithm: 'Argon2id';
  readonly memoryKiB: number;
  readonly iterations: number;
  readonly parallelism: number;
  readonly saltBase64: string;
}

export interface AesGcmParameters {
  readonly algorithm: 'AES-256-GCM';
  readonly nonceBase64: string;
  readonly tagLengthBits: 128;
}

/**
 * Unencrypted, authenticated header stored inside a `.bmbackup` envelope.
 * The device database encryption key is NEVER included in backup headers or payloads.
 */
export interface BmBackupHeader {
  readonly format: typeof BMBACKUP_FORMAT_ID;
  readonly formatVersion: typeof BMBACKUP_FORMAT_VERSION;
  readonly createdAt: IsoTimestamp;
  readonly kdf: Argon2idParameters;
  readonly cipher: AesGcmParameters;
  /** Disabled by default; users must explicitly opt in. */
  readonly includesRawSms: boolean;
}

/** Decrypted payload contents. Never contains Keystore keys, auth tokens, passwords, or signing keys. */
export interface BmBackupPayload {
  readonly banks: readonly Bank[];
  readonly accounts: readonly Account[];
  readonly transactions: readonly Transaction[];
  readonly categories: readonly Category[];
  readonly transactionAudits: readonly TransactionAudit[];
  readonly appSettings: AppSettings;
  readonly rawSmsMessages?: readonly RawSmsMessage[];
}

export interface BackupValidationReport {
  readonly valid: boolean;
  readonly formatVersion?: string;
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
  readonly counts?: {
    readonly banks: number;
    readonly accounts: number;
    readonly transactions: number;
    readonly categories: number;
    readonly transactionAudits: number;
    readonly rawSmsMessages: number;
  };
}
