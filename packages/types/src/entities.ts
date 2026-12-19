import type { CurrencyCode } from './money';

/** Stable UUIDv4 / UUIDv7 string identifier. */
export type EntityId = string;

/** ISO 8601 UTC timestamp string (e.g. "2026-12-18T10:59:05.000Z"). */
export type IsoTimestamp = string;

export type TransactionType = 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'REFUND' | 'FEE';

export type TransactionSource = 'SMS' | 'MANUAL' | 'FILE';

export type ConfidenceLevel = 'HIGH' | 'MEDIUM' | 'LOW';

export type AccountType = 'CHECKING' | 'SAVINGS' | 'DEPOSIT' | 'LOAN' | 'WALLET' | 'OTHER';

export type SmsProcessingStatus =
  | 'PENDING'
  | 'PARSED'
  | 'NEEDS_REVIEW'
  | 'IGNORED'
  | 'FAILED'
  | 'DUPLICATE';

export type AuditAction = 'CREATE' | 'UPDATE' | 'DELETE' | 'RESTORE' | 'REPROCESS';

export type ImportJobStatus = 'PENDING' | 'VALIDATING' | 'COMPLETED' | 'PARTIAL' | 'FAILED';

export type BackupStatus = 'CREATED' | 'VERIFIED' | 'RESTORED' | 'FAILED';

export type CategoryKind = 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'FEE' | 'REFUND';

/** Represents a banking institution (distinct from an Account). */
export interface Bank {
  readonly id: EntityId;
  readonly nameFa: string;
  readonly nameEn?: string;
  readonly code?: string;
  /** Known SMS sender identifiers normalized for matching (e.g., short codes / names). */
  readonly smsSenders: readonly string[];
  readonly isActive: boolean;
  readonly createdAt: IsoTimestamp;
  readonly updatedAt: IsoTimestamp;
}

/**
 * Masked card or account identifier linked to an Account.
 * Full card numbers (PAN) must NEVER be stored or sent to any server.
 */
export interface AccountIdentifier {
  readonly id: EntityId;
  readonly kind: 'MASKED_CARD' | 'MASKED_ACCOUNT' | 'MASKED_IBAN';
  /** e.g., "6037-****-****-1234" or last 4 digits. */
  readonly maskedValue: string;
  readonly last4?: string;
  readonly label?: string;
}

/**
 * Redacted, PII-free SMS notification format profile stored on an Account.
 * Raw SMS text, actual amounts, balances, and unmasked 16-digit PANs must NEVER be stored here.
 */
export interface AccountSmsFormatProfile {
  /** Sample SMS with all numbers, amounts, balances, dates, refs, and card PANs replaced by placeholders. */
  readonly redactedTemplate: string;
  readonly currencyHint: CurrencyCode;
  readonly amountLabel?: string;
  readonly balanceLabel?: string;
  readonly referenceLabel?: string;
  readonly incomeKeywords: readonly string[];
  readonly expenseKeywords: readonly string[];
  readonly hasTimestamp: boolean;
  readonly hasMaskedIdentifier: boolean;
  readonly confidence: ConfidenceLevel;
  readonly isManuallyMapped: boolean;
  readonly updatedAt: IsoTimestamp;
}

/** Represents a user's bank account. One bank may have multiple accounts. */
export interface Account {
  readonly id: EntityId;
  readonly bankId: EntityId;
  readonly title: string;
  readonly type: AccountType;
  readonly currency: CurrencyCode;
  readonly identifiers: readonly AccountIdentifier[];
  /**
   * Optional balance observed from an SMS message.
   * Always clearly labeled as SMS-derived, NEVER as a verified live bank balance.
   */
  readonly lastSmsObservedBalanceIrr?: number;
  readonly lastSmsObservedAt?: IsoTimestamp;
  /** Optional redacted SMS format pattern learned during account setup (no raw SMS stored). */
  readonly smsFormatProfile?: AccountSmsFormatProfile;
  readonly isDisabled: boolean;
  readonly createdAt: IsoTimestamp;
  readonly updatedAt: IsoTimestamp;
  readonly deletedAt?: IsoTimestamp;
}

export interface Category {
  readonly id: EntityId;
  readonly nameFa: string;
  readonly nameEn?: string;
  readonly kind: CategoryKind;
  readonly parentId?: EntityId;
  readonly isSystem: boolean;
  readonly sortOrder: number;
  readonly createdAt: IsoTimestamp;
  readonly updatedAt: IsoTimestamp;
  readonly deletedAt?: IsoTimestamp;
}

/**
 * Core Transaction domain contract.
 * Preserves compatibility with the required baseline contract while adding
 * explicit category/balance/normalization extensions documented in docs/DATA-MODEL.md.
 */
export interface Transaction {
  readonly id: EntityId;
  readonly accountId: EntityId;
  readonly type: TransactionType;
  /** Integer monetary amount in `currency` (never floating point). */
  readonly amount: number;
  readonly currency: CurrencyCode;
  /** Canonical integer monetary value normalized to IRR (1 IRT = 10 IRR). */
  readonly normalizedAmountIrr?: number;
  /** When the financial transaction occurred (ISO 8601). */
  readonly transactionAt: IsoTimestamp;
  /** When the source SMS was received on the device, distinct from transactionAt. */
  readonly receivedAt?: IsoTimestamp;
  readonly categoryId?: EntityId;
  readonly description?: string;
  readonly referenceNumber?: string;
  /** Deterministic fingerprint used alongside referenceNumber for duplicate detection. */
  readonly deduplicationKey?: string;
  readonly source: TransactionSource;
  readonly sourceMessageId?: EntityId;
  readonly parserVersion?: string;
  readonly confidence?: ConfidenceLevel;
  /** Links both legs of an internal transfer so neither leg inflates income or expense. */
  readonly transferGroupId?: EntityId;
  /** Optional SMS-reported balance after transaction; NOT a verified bank balance. */
  readonly smsObservedBalanceIrr?: number;
  readonly createdAt: IsoTimestamp;
  readonly updatedAt: IsoTimestamp;
  /** Soft-delete timestamp. Deleted transactions must not silently reappear on SMS reprocessing. */
  readonly deletedAt?: IsoTimestamp;
}

/** Local-only record of an incoming/historical banking SMS. Never leaves the device unencrypted. */
export interface RawSmsMessage {
  readonly id: EntityId;
  readonly senderRaw: string;
  readonly senderNormalized: string;
  readonly body: string;
  readonly receivedAt: IsoTimestamp;
  readonly ingestedAt: IsoTimestamp;
  /** SHA-256 hash of normalized sender + body + received window for idempotent ingestion. */
  readonly contentHash: string;
  readonly bankId?: EntityId;
  readonly processingStatus: SmsProcessingStatus;
  readonly attemptCount: number;
  readonly lastParserRunId?: EntityId;
  readonly lastErrorCode?: string;
  readonly origin: 'LIVE_RECEIVER' | 'INBOX_IMPORT' | 'FILE_IMPORT';
  readonly createdAt: IsoTimestamp;
  readonly updatedAt: IsoTimestamp;
}

export interface ParserRun {
  readonly id: EntityId;
  readonly messageId: EntityId;
  readonly parserId: string;
  readonly parserVersion: string;
  readonly status: 'SUCCESS' | 'PARTIAL' | 'NO_MATCH' | 'ERROR';
  readonly confidence?: ConfidenceLevel;
  readonly confidenceScore?: number;
  readonly warnings: readonly string[];
  readonly errors: readonly string[];
  readonly producedTransactionId?: EntityId;
  readonly executedAt: IsoTimestamp;
}

/** Immutable audit trail entry for edits, deletes, restores, and reprocessing. */
export interface TransactionAudit {
  readonly id: EntityId;
  readonly transactionId: EntityId;
  readonly action: AuditAction;
  readonly actor: 'USER' | 'PARSER' | 'BACKUP_RESTORE' | 'FILE_IMPORT';
  readonly changedFields: readonly string[];
  /** Minimal serialized diff snapshot (stored strictly locally, never logged or uploaded). */
  readonly previousStateJson?: string;
  readonly nextStateJson?: string;
  readonly reason?: string;
  readonly occurredAt: IsoTimestamp;
}

export interface ImportJob {
  readonly id: EntityId;
  readonly sourceType: 'CSV' | 'JSON' | 'SMS_INBOX' | 'BACKUP';
  readonly status: ImportJobStatus;
  readonly totalRecords: number;
  readonly importedRecords: number;
  readonly duplicateRecords: number;
  readonly failedRecords: number;
  readonly startedAt: IsoTimestamp;
  readonly completedAt?: IsoTimestamp;
  readonly summaryNotes?: string;
}

export interface BackupHistory {
  readonly id: EntityId;
  readonly formatVersion: string;
  readonly direction: 'EXPORT' | 'IMPORT_REPLACE' | 'IMPORT_MERGE';
  readonly status: BackupStatus;
  readonly includesRawSms: boolean;
  readonly recordCounts: {
    readonly banks: number;
    readonly accounts: number;
    readonly transactions: number;
    readonly categories: number;
    readonly audits: number;
    readonly rawSms: number;
  };
  readonly createdAt: IsoTimestamp;
  readonly errorCode?: string;
}

export interface AppSettings {
  readonly id: 'singleton';
  readonly locale: 'fa-IR' | 'en-US';
  readonly calendarSystem: 'PERSIAN' | 'GREGORIAN';
  readonly displayCurrency: CurrencyCode;
  readonly autoSmsParsingEnabled: boolean;
  readonly includeRawSmsInBackupByDefault: false;
  readonly lockTimeoutSeconds: number;
  readonly schemaVersion: number;
  readonly updatedAt: IsoTimestamp;
}

export type RecurrenceFrequency = 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export type RecurringTransactionType = Exclude<TransactionType, 'TRANSFER'>;

export type RecurringDueState =
  | 'OVERDUE'
  | 'DUE_TODAY'
  | 'UPCOMING'
  | 'SCHEDULED'
  | 'PAUSED'
  | 'COMPLETED';

/** Local-only recurring transaction schedule rule with automated reminder metadata. */
export interface RecurringTransaction {
  readonly id: EntityId;
  readonly title: string;
  readonly accountId: EntityId;
  readonly type: RecurringTransactionType;
  /** Integer monetary amount in `currency` (never floating point). */
  readonly amount: number;
  readonly currency: CurrencyCode;
  readonly normalizedAmountIrr?: number;
  readonly categoryId?: EntityId;
  readonly description?: string;
  readonly frequency: RecurrenceFrequency;
  /** ISO date-time representing the original anchor date (preserves day-of-month across short months). */
  readonly startDate: IsoTimestamp;
  /** Optional inclusive ISO date-time after which no further occurrences are scheduled. */
  readonly endDate?: IsoTimestamp;
  /** ISO date-time of the next occurrence awaiting confirmation or auto-recording. */
  readonly nextDueAt: IsoTimestamp;
  /** Days before `nextDueAt` to surface an automated reminder (0..30). */
  readonly reminderDaysBefore: number;
  /** When true, due occurrences are automatically posted idempotently on app load/refresh. */
  readonly autoRecord: boolean;
  /** When false, reminders and auto-recording are paused. */
  readonly isActive: boolean;
  /** Number of occurrences recorded into the ledger so far. */
  readonly occurrenceCount: number;
  /** ISO timestamp of the last occurrence due date that was recorded or skipped. */
  readonly lastProcessedDueAt?: IsoTimestamp;
  /** ISO timestamp of the due date for which a browser notification was already shown. */
  readonly lastNotifiedForDueAt?: IsoTimestamp;
  readonly createdAt: IsoTimestamp;
  readonly updatedAt: IsoTimestamp;
  readonly deletedAt?: IsoTimestamp;
}

