import type {
  Account,
  AppSettings,
  BackupHistory,
  Bank,
  Category,
  EntityId,
  ImportJob,
  IsoTimestamp,
  ParserRun,
  RawSmsMessage,
  RecurringTransaction,
  SmsProcessingStatus,
  Transaction,
  TransactionAudit,
  TransactionSource,
  TransactionType,
} from './entities';

export interface TransactionQueryFilter {
  readonly accountId?: EntityId;
  readonly bankId?: EntityId;
  readonly categoryId?: EntityId;
  readonly type?: TransactionType;
  readonly source?: TransactionSource;
  readonly fromDate?: IsoTimestamp;
  readonly toDate?: IsoTimestamp;
  readonly searchText?: string;
  readonly includeDeleted?: boolean;
  readonly limit?: number;
  readonly offset?: number;
}

export interface BankRepository {
  getById(id: EntityId): Promise<Bank | null>;
  listAll(options?: { readonly activeOnly?: boolean }): Promise<readonly Bank[]>;
  upsert(bank: Bank): Promise<void>;
}

export interface AccountRepository {
  getById(id: EntityId): Promise<Account | null>;
  listByBank(bankId: EntityId): Promise<readonly Account[]>;
  listAll(options?: { readonly includeDisabled?: boolean; readonly includeDeleted?: boolean }): Promise<readonly Account[]>;
  upsert(account: Account): Promise<void>;
  softDelete(id: EntityId, deletedAt: IsoTimestamp): Promise<void>;
}

export interface TransactionRepository {
  getById(id: EntityId): Promise<Transaction | null>;
  findByReference(accountId: EntityId, referenceNumber: string): Promise<Transaction | null>;
  findBySourceMessageId(sourceMessageId: EntityId): Promise<Transaction | null>;
  query(filter: TransactionQueryFilter): Promise<readonly Transaction[]>;
  upsertWithAudit(transaction: Transaction, audit: TransactionAudit): Promise<void>;
  softDeleteWithAudit(id: EntityId, deletedAt: IsoTimestamp, audit: TransactionAudit): Promise<void>;
}

export interface CategoryRepository {
  getById(id: EntityId): Promise<Category | null>;
  listAll(options?: { readonly includeDeleted?: boolean }): Promise<readonly Category[]>;
  upsert(category: Category): Promise<void>;
}

export interface RawSmsRepository {
  getById(id: EntityId): Promise<RawSmsMessage | null>;
  findByContentHash(contentHash: string): Promise<RawSmsMessage | null>;
  listByStatus(status: SmsProcessingStatus, limit?: number): Promise<readonly RawSmsMessage[]>;
  enqueue(message: RawSmsMessage): Promise<void>;
  recordParserRun(run: ParserRun, nextStatus: SmsProcessingStatus): Promise<void>;
}

export interface AuditRepository {
  listByTransaction(transactionId: EntityId): Promise<readonly TransactionAudit[]>;
  append(entry: TransactionAudit): Promise<void>;
}

export interface ImportJobRepository {
  getById(id: EntityId): Promise<ImportJob | null>;
  listRecent(limit?: number): Promise<readonly ImportJob[]>;
  upsert(job: ImportJob): Promise<void>;
}

export interface BackupHistoryRepository {
  listRecent(limit?: number): Promise<readonly BackupHistory[]>;
  append(entry: BackupHistory): Promise<void>;
}

export interface AppSettingsRepository {
  get(): Promise<AppSettings | null>;
  save(settings: AppSettings): Promise<void>;
}

export interface RecurringTransactionRepository {
  getById(id: EntityId): Promise<RecurringTransaction | null>;
  listAll(options?: { readonly includeDeleted?: boolean }): Promise<readonly RecurringTransaction[]>;
  upsert(rule: RecurringTransaction): Promise<void>;
  softDelete(id: EntityId, deletedAt: IsoTimestamp): Promise<void>;
}

export interface LocalRepositoryRegistry {
  readonly banks: BankRepository;
  readonly accounts: AccountRepository;
  readonly transactions: TransactionRepository;
  readonly categories: CategoryRepository;
  readonly rawSms: RawSmsRepository;
  readonly audits: AuditRepository;
  readonly importJobs: ImportJobRepository;
  readonly backupHistory: BackupHistoryRepository;
  readonly settings: AppSettingsRepository;
  readonly recurringTransactions: RecurringTransactionRepository;
}
