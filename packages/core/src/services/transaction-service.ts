import type {
  AccountRepository,
  BankRepository,
  ConfidenceLevel,
  CurrencyCode,
  EntityId,
  IsoTimestamp,
  Transaction,
  TransactionAudit,
  TransactionRepository,
  TransactionSource,
  TransactionType,
} from '@bank-manager/types';
import { DomainRuleError } from '../errors';
import { normalizeToIrr } from '../money';
import { type Clock, cryptoIdGenerator, type IdGenerator, systemClock } from '../ports';

export interface CreateTransactionInput {
  readonly accountId: EntityId;
  readonly type: TransactionType;
  readonly amount: number;
  readonly currency: CurrencyCode;
  readonly transactionAt: IsoTimestamp;
  readonly receivedAt?: IsoTimestamp;
  readonly categoryId?: EntityId;
  readonly description?: string;
  readonly referenceNumber?: string;
  readonly source: TransactionSource;
  readonly sourceMessageId?: EntityId;
  readonly parserVersion?: string;
  readonly confidence?: ConfidenceLevel;
  readonly transferGroupId?: EntityId;
  readonly smsObservedBalanceIrr?: number;
  readonly actor?: TransactionAudit['actor'];
}

export interface UpdateTransactionInput {
  readonly type?: TransactionType;
  readonly amount?: number;
  readonly currency?: CurrencyCode;
  readonly transactionAt?: IsoTimestamp;
  readonly categoryId?: EntityId | null;
  readonly description?: string | null;
  readonly referenceNumber?: string | null;
  readonly reason?: string;
}

export interface CreateInternalTransferInput {
  readonly fromAccountId: EntityId;
  readonly toAccountId: EntityId;
  readonly amount: number;
  readonly currency: CurrencyCode;
  readonly transactionAt: IsoTimestamp;
  readonly description?: string;
  readonly referenceNumber?: string;
}

export interface TransactionServiceDeps {
  readonly transactions: TransactionRepository;
  readonly accounts: AccountRepository;
  readonly banks: BankRepository;
  readonly clock?: Clock;
  readonly ids?: IdGenerator;
}

function buildDeduplicationKey(
  bankCode: string | undefined,
  referenceNumber: string | undefined,
  amountIrr: number,
  transactionAt: IsoTimestamp,
): string {
  const bankPart = bankCode ?? 'UNKNOWN_BANK';
  if (referenceNumber !== undefined && referenceNumber.trim().length > 0) {
    return `REF:${bankPart}:${referenceNumber.trim().toUpperCase()}`;
  }
  const minuteSlice = transactionAt.slice(0, 16);
  return `FALLBACK:${bankPart}:${String(amountIrr)}:${minuteSlice}`;
}

function computeChangedFields(prev: Transaction, next: Transaction): string[] {
  const keys: readonly (keyof Transaction)[] = [
    'type',
    'amount',
    'currency',
    'normalizedAmountIrr',
    'transactionAt',
    'categoryId',
    'description',
    'referenceNumber',
    'deduplicationKey',
    'deletedAt',
  ];
  return keys.filter((k) => prev[k] !== next[k]);
}

/**
 * Financial ledger workflow service enforcing:
 * - Integer-only IRR/IRT monetary arithmetic & normalization
 * - Reference-number-first duplicate prevention
 * - Soft-delete suppression (deleted SMS transactions must NEVER silently reappear on reprocessing)
 * - Paired internal transfers sharing `transferGroupId`
 * - Immutable audit entries on every CREATE, UPDATE, and DELETE
 */
export class TransactionService {
  private readonly clock: Clock;
  private readonly ids: IdGenerator;

  constructor(private readonly deps: TransactionServiceDeps) {
    this.clock = deps.clock ?? systemClock;
    this.ids = deps.ids ?? cryptoIdGenerator;
  }

  async createTransaction(input: CreateTransactionInput): Promise<Transaction> {
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
      throw new DomainRuleError(
        'VALIDATION_ERROR',
        'Transaction amount must be a positive safe integer.',
      );
    }

    const account = await this.deps.accounts.getById(input.accountId);
    if (account === null || account.deletedAt !== undefined) {
      throw new DomainRuleError('NOT_FOUND', 'Referenced account does not exist.');
    }

    const bank = await this.deps.banks.getById(account.bankId);
    const normalized = normalizeToIrr(input.amount, input.currency);

    // Protect soft-deleted SMS transactions from silently reappearing during reprocessing.
    if (input.sourceMessageId !== undefined) {
      const existingByMessage = await this.deps.transactions.findBySourceMessageId(
        input.sourceMessageId,
      );
      if (existingByMessage !== null) {
        if (existingByMessage.deletedAt !== undefined) {
          throw new DomainRuleError(
            'DELETED_SMS_SUPPRESSED',
            'A transaction from this SMS was previously deleted by the user and will not be recreated.',
          );
        }
        throw new DomainRuleError(
          'DUPLICATE_TRANSACTION',
          'A transaction has already been created from this SMS message.',
        );
      }
    }

    // Reference-number-first duplicate check within account.
    if (input.referenceNumber !== undefined && input.referenceNumber.trim().length > 0) {
      const refTrimmed = input.referenceNumber.trim();
      const existingByRef = await this.deps.transactions.findByReference(account.id, refTrimmed);
      if (existingByRef !== null) {
        if (existingByRef.deletedAt !== undefined && input.source === 'SMS') {
          throw new DomainRuleError(
            'DELETED_SMS_SUPPRESSED',
            'A matching reference transaction was previously deleted and will not reappear during SMS reprocessing.',
          );
        }
        throw new DomainRuleError(
          'DUPLICATE_TRANSACTION',
          `Duplicate transaction reference number "${refTrimmed}" on this account.`,
        );
      }
    }

    const now = this.clock.nowIso();
    const tx: Transaction = {
      id: this.ids.nextId(),
      accountId: account.id,
      type: input.type,
      amount: input.amount,
      currency: input.currency,
      normalizedAmountIrr: normalized.amountIrr,
      transactionAt: input.transactionAt,
      deduplicationKey: buildDeduplicationKey(
        bank?.code,
        input.referenceNumber,
        normalized.amountIrr,
        input.transactionAt,
      ),
      source: input.source,
      createdAt: now,
      updatedAt: now,
      ...(input.receivedAt !== undefined ? { receivedAt: input.receivedAt } : {}),
      ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
      ...(input.description !== undefined && input.description.trim().length > 0
        ? { description: input.description.trim() }
        : {}),
      ...(input.referenceNumber !== undefined && input.referenceNumber.trim().length > 0
        ? { referenceNumber: input.referenceNumber.trim() }
        : {}),
      ...(input.sourceMessageId !== undefined ? { sourceMessageId: input.sourceMessageId } : {}),
      ...(input.parserVersion !== undefined ? { parserVersion: input.parserVersion } : {}),
      ...(input.confidence !== undefined ? { confidence: input.confidence } : {}),
      ...(input.transferGroupId !== undefined ? { transferGroupId: input.transferGroupId } : {}),
      ...(input.smsObservedBalanceIrr !== undefined
        ? { smsObservedBalanceIrr: input.smsObservedBalanceIrr }
        : {}),
    };

    const audit: TransactionAudit = {
      id: this.ids.nextId(),
      transactionId: tx.id,
      action: 'CREATE',
      actor: input.actor ?? (input.source === 'SMS' ? 'PARSER' : input.source === 'FILE' ? 'FILE_IMPORT' : 'USER'),
      changedFields: Object.keys(tx),
      nextStateJson: JSON.stringify(tx),
      occurredAt: now,
    };

    await this.deps.transactions.upsertWithAudit(tx, audit);
    return tx;
  }

  async updateTransaction(
    transactionId: EntityId,
    patch: UpdateTransactionInput,
  ): Promise<Transaction> {
    const existing = await this.deps.transactions.getById(transactionId);
    if (existing === null || existing.deletedAt !== undefined) {
      throw new DomainRuleError('NOT_FOUND', 'Transaction not found.');
    }

    const nextAmount = patch.amount ?? existing.amount;
    const nextCurrency = patch.currency ?? existing.currency;
    if (!Number.isSafeInteger(nextAmount) || nextAmount <= 0) {
      throw new DomainRuleError(
        'VALIDATION_ERROR',
        'Updated amount must be a positive safe integer.',
      );
    }

    const normalized = normalizeToIrr(nextAmount, nextCurrency);
    const account = await this.deps.accounts.getById(existing.accountId);
    const bank = account !== null ? await this.deps.banks.getById(account.bankId) : null;

    const { categoryId: _oldCat, description: _oldDesc, referenceNumber: _oldRef, ...rest } = existing;

    const nextCategoryId = patch.categoryId === null ? undefined : (patch.categoryId ?? existing.categoryId);
    const nextDescription =
      patch.description === null
        ? undefined
        : patch.description !== undefined
          ? patch.description.trim()
          : existing.description;
    const nextReference =
      patch.referenceNumber === null
        ? undefined
        : patch.referenceNumber !== undefined
          ? patch.referenceNumber.trim()
          : existing.referenceNumber;
    const nextTransactionAt = patch.transactionAt ?? existing.transactionAt;
    const now = this.clock.nowIso();

    const updated: Transaction = {
      ...rest,
      type: patch.type ?? existing.type,
      amount: nextAmount,
      currency: nextCurrency,
      normalizedAmountIrr: normalized.amountIrr,
      transactionAt: nextTransactionAt,
      deduplicationKey: buildDeduplicationKey(
        bank?.code,
        nextReference,
        normalized.amountIrr,
        nextTransactionAt,
      ),
      updatedAt: now,
      ...(nextCategoryId !== undefined ? { categoryId: nextCategoryId } : {}),
      ...(nextDescription !== undefined && nextDescription.length > 0
        ? { description: nextDescription }
        : {}),
      ...(nextReference !== undefined && nextReference.length > 0
        ? { referenceNumber: nextReference }
        : {}),
    };

    const changedFields = computeChangedFields(existing, updated);
    const audit: TransactionAudit = {
      id: this.ids.nextId(),
      transactionId: existing.id,
      action: 'UPDATE',
      actor: 'USER',
      changedFields,
      previousStateJson: JSON.stringify(existing),
      nextStateJson: JSON.stringify(updated),
      occurredAt: now,
      ...(patch.reason !== undefined ? { reason: patch.reason } : {}),
    };

    await this.deps.transactions.upsertWithAudit(updated, audit);
    return updated;
  }

  async softDeleteTransaction(transactionId: EntityId, reason?: string): Promise<void> {
    const existing = await this.deps.transactions.getById(transactionId);
    if (existing === null || existing.deletedAt !== undefined) {
      throw new DomainRuleError('NOT_FOUND', 'Transaction not found.');
    }

    const now = this.clock.nowIso();
    const audit: TransactionAudit = {
      id: this.ids.nextId(),
      transactionId: existing.id,
      action: 'DELETE',
      actor: 'USER',
      changedFields: ['deletedAt'],
      previousStateJson: JSON.stringify(existing),
      nextStateJson: JSON.stringify({ ...existing, deletedAt: now, updatedAt: now }),
      occurredAt: now,
      ...(reason !== undefined ? { reason } : {}),
    };

    await this.deps.transactions.softDeleteWithAudit(existing.id, now, audit);
  }

  /**
   * Creates two linked TRANSFER records sharing `transferGroupId` so internal account movement
   * never inflates income or expense totals.
   */
  async createInternalTransfer(
    input: CreateInternalTransferInput,
  ): Promise<{ readonly outgoing: Transaction; readonly incoming: Transaction; readonly transferGroupId: EntityId }> {
    if (input.fromAccountId === input.toAccountId) {
      throw new DomainRuleError(
        'INVALID_TRANSFER',
        'Internal transfer source and destination accounts must be different.',
      );
    }

    const fromAccount = await this.deps.accounts.getById(input.fromAccountId);
    const toAccount = await this.deps.accounts.getById(input.toAccountId);
    if (fromAccount === null || toAccount === null) {
      throw new DomainRuleError('NOT_FOUND', 'Both transfer accounts must exist.');
    }

    const transferGroupId = this.ids.nextId();
    const outgoing = await this.createTransaction({
      accountId: fromAccount.id,
      type: 'TRANSFER',
      amount: input.amount,
      currency: input.currency,
      transactionAt: input.transactionAt,
      source: 'MANUAL',
      transferGroupId,
      ...(input.description !== undefined ? { description: `انتقال خروجی: ${input.description}` } : {}),
      ...(input.referenceNumber !== undefined ? { referenceNumber: input.referenceNumber } : {}),
    });

    const incoming = await this.createTransaction({
      accountId: toAccount.id,
      type: 'TRANSFER',
      amount: input.amount,
      currency: input.currency,
      transactionAt: input.transactionAt,
      source: 'MANUAL',
      transferGroupId,
      ...(input.description !== undefined ? { description: `انتقال ورودی: ${input.description}` } : {}),
      ...(input.referenceNumber !== undefined ? { referenceNumber: `${input.referenceNumber}-IN` } : {}),
    });

    return { outgoing, incoming, transferGroupId };
  }
}
