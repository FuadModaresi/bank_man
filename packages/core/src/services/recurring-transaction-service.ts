import type {
  AccountRepository,
  CurrencyCode,
  EntityId,
  IsoTimestamp,
  RecurrenceFrequency,
  RecurringDueState,
  RecurringTransaction,
  RecurringTransactionRepository,
  RecurringTransactionType,
  Transaction,
} from '@bank-manager/types';
import { DomainRuleError } from '../errors';
import { normalizeToIrr } from '../money';
import { type Clock, cryptoIdGenerator, type IdGenerator, systemClock } from '../ports';
import type { TransactionService } from './transaction-service';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MAX_AUTO_CATCHUP_OCCURRENCES = 24;

export interface CreateRecurringRuleInput {
  readonly title: string;
  readonly accountId: EntityId;
  readonly type: RecurringTransactionType;
  readonly amount: number;
  readonly currency: CurrencyCode;
  readonly categoryId?: EntityId;
  readonly description?: string;
  readonly frequency: RecurrenceFrequency;
  readonly startDate: IsoTimestamp;
  readonly endDate?: IsoTimestamp;
  readonly reminderDaysBefore: number;
  readonly autoRecord: boolean;
}

export interface UpdateRecurringRuleInput {
  readonly title?: string;
  readonly accountId?: EntityId;
  readonly type?: RecurringTransactionType;
  readonly amount?: number;
  readonly currency?: CurrencyCode;
  readonly categoryId?: EntityId | null;
  readonly description?: string | null;
  readonly frequency?: RecurrenceFrequency;
  readonly startDate?: IsoTimestamp;
  readonly endDate?: IsoTimestamp | null;
  readonly nextDueAt?: IsoTimestamp;
  readonly reminderDaysBefore?: number;
  readonly autoRecord?: boolean;
  readonly isActive?: boolean;
}

export interface RecurringRuleStatus {
  readonly state: RecurringDueState;
  /** Whole calendar days from today (UTC) until `nextDueAt`. Negative = overdue. */
  readonly daysUntilDue: number;
  /** True when the rule is active and overdue, due today, or within `reminderDaysBefore`. */
  readonly needsReminder: boolean;
  /** True when the user can immediately record the due occurrence (overdue or due today). */
  readonly isDueNow: boolean;
}

export interface RecurringTransactionServiceDeps {
  readonly recurringTransactions: RecurringTransactionRepository;
  readonly accounts: AccountRepository;
  readonly transactionService: TransactionService;
  readonly clock?: Clock;
  readonly ids?: IdGenerator;
}

export interface RecurringMonthlyEstimate {
  readonly monthlyInflowIrr: number;
  readonly monthlyOutflowIrr: number;
  readonly activeRuleCount: number;
  readonly reminderCount: number;
  readonly dueNowCount: number;
}

function toUtcDayNumber(iso: IsoTimestamp): number {
  const d = new Date(iso);
  return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / MS_PER_DAY);
}

function daysInUtcMonth(year: number, monthZeroBased: number): number {
  return new Date(Date.UTC(year, monthZeroBased + 1, 0)).getUTCDate();
}

/**
 * Advances a recurring due date by one `WEEKLY`, `MONTHLY`, or `YEARLY` interval.
 * Uses `anchorIso` day-of-month/month so Jan 31 -> Feb 28 -> Mar 31 never drifts.
 */
export function computeNextDueDate(
  anchorIso: IsoTimestamp,
  currentDueIso: IsoTimestamp,
  frequency: RecurrenceFrequency,
): IsoTimestamp {
  const anchor = new Date(anchorIso);
  const current = new Date(currentDueIso);
  if (Number.isNaN(anchor.getTime()) || Number.isNaN(current.getTime())) {
    throw new DomainRuleError('VALIDATION_ERROR', 'Invalid recurring schedule timestamp.');
  }

  const hh = anchor.getUTCHours();
  const mm = anchor.getUTCMinutes();
  const ss = anchor.getUTCSeconds();
  const ms = anchor.getUTCMilliseconds();

  if (frequency === 'WEEKLY') {
    const next = new Date(
      Date.UTC(
        current.getUTCFullYear(),
        current.getUTCMonth(),
        current.getUTCDate() + 7,
        hh,
        mm,
        ss,
        ms,
      ),
    );
    return next.toISOString();
  }

  if (frequency === 'MONTHLY') {
    const totalMonths = current.getUTCFullYear() * 12 + current.getUTCMonth() + 1;
    const targetYear = Math.floor(totalMonths / 12);
    const targetMonth = totalMonths % 12;
    const maxDay = daysInUtcMonth(targetYear, targetMonth);
    const targetDay = Math.min(anchor.getUTCDate(), maxDay);
    return new Date(Date.UTC(targetYear, targetMonth, targetDay, hh, mm, ss, ms)).toISOString();
  }

  // YEARLY
  const targetYear = current.getUTCFullYear() + 1;
  const targetMonth = anchor.getUTCMonth();
  const maxDay = daysInUtcMonth(targetYear, targetMonth);
  const targetDay = Math.min(anchor.getUTCDate(), maxDay);
  return new Date(Date.UTC(targetYear, targetMonth, targetDay, hh, mm, ss, ms)).toISOString();
}

export function isPastEndDate(nextDueIso: IsoTimestamp, endDateIso?: IsoTimestamp): boolean {
  if (endDateIso === undefined) return false;
  return toUtcDayNumber(nextDueIso) > toUtcDayNumber(endDateIso);
}

/**
 * Computes the current reminder status of a recurring rule relative to `nowIso`.
 */
export function evaluateRecurringStatus(
  rule: RecurringTransaction,
  nowIso: IsoTimestamp,
): RecurringRuleStatus {
  const daysUntilDue = toUtcDayNumber(rule.nextDueAt) - toUtcDayNumber(nowIso);

  if (rule.deletedAt !== undefined || isPastEndDate(rule.nextDueAt, rule.endDate)) {
    return { state: 'COMPLETED', daysUntilDue, needsReminder: false, isDueNow: false };
  }
  if (!rule.isActive) {
    return { state: 'PAUSED', daysUntilDue, needsReminder: false, isDueNow: false };
  }
  if (daysUntilDue < 0) {
    return { state: 'OVERDUE', daysUntilDue, needsReminder: true, isDueNow: true };
  }
  if (daysUntilDue === 0) {
    return { state: 'DUE_TODAY', daysUntilDue, needsReminder: true, isDueNow: true };
  }
  if (daysUntilDue <= rule.reminderDaysBefore) {
    return { state: 'UPCOMING', daysUntilDue, needsReminder: true, isDueNow: false };
  }
  return { state: 'SCHEDULED', daysUntilDue, needsReminder: false, isDueNow: false };
}

/**
 * Estimates normalized monthly committed inflow/outflow across active recurring rules
 * using safe integer arithmetic.
 */
export function estimateRecurringMonthlySummary(
  rules: readonly RecurringTransaction[],
  nowIso: IsoTimestamp,
): RecurringMonthlyEstimate {
  let monthlyInflowIrr = 0;
  let monthlyOutflowIrr = 0;
  let activeRuleCount = 0;
  let reminderCount = 0;
  let dueNowCount = 0;

  for (const rule of rules) {
    const status = evaluateRecurringStatus(rule, nowIso);
    if (status.state === 'COMPLETED') continue;
    if (status.needsReminder) reminderCount += 1;
    if (status.isDueNow) dueNowCount += 1;
    if (!rule.isActive) continue;

    activeRuleCount += 1;
    const baseIrr = rule.normalizedAmountIrr ?? normalizeToIrr(rule.amount, rule.currency).amountIrr;
    const monthlyEquivalentIrr =
      rule.frequency === 'WEEKLY'
        ? Math.round((baseIrr * 52) / 12)
        : rule.frequency === 'YEARLY'
          ? Math.round(baseIrr / 12)
          : baseIrr;

    if (rule.type === 'INCOME' || rule.type === 'REFUND') {
      monthlyInflowIrr += monthlyEquivalentIrr;
    } else {
      monthlyOutflowIrr += monthlyEquivalentIrr;
    }
  }

  return {
    monthlyInflowIrr,
    monthlyOutflowIrr,
    activeRuleCount,
    reminderCount,
    dueNowCount,
  };
}

function buildOccurrenceReference(ruleId: EntityId, dueIso: IsoTimestamp): string {
  return `REC:${ruleId}:${dueIso.slice(0, 10)}`;
}

/**
 * Domain service managing local-first recurring transaction rules,
 * automated reminder evaluation, idempotent occurrence recording, and auto-posting.
 */
export class RecurringTransactionService {
  private readonly clock: Clock;
  private readonly ids: IdGenerator;

  constructor(private readonly deps: RecurringTransactionServiceDeps) {
    this.clock = deps.clock ?? systemClock;
    this.ids = deps.ids ?? cryptoIdGenerator;
  }

  async createRule(input: CreateRecurringRuleInput): Promise<RecurringTransaction> {
    const title = input.title.trim();
    if (title.length === 0) {
      throw new DomainRuleError('VALIDATION_ERROR', 'عنوان تراکنش دوره‌ای الزامی است.');
    }
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
      throw new DomainRuleError('VALIDATION_ERROR', 'مبلغ باید یک عدد صحیح مثبت باشد.');
    }
    if (!Number.isInteger(input.reminderDaysBefore) || input.reminderDaysBefore < 0 || input.reminderDaysBefore > 30) {
      throw new DomainRuleError('VALIDATION_ERROR', 'تعداد روز یادآوری باید بین ۰ تا ۳۰ باشد.');
    }
    if (input.endDate !== undefined && toUtcDayNumber(input.endDate) < toUtcDayNumber(input.startDate)) {
      throw new DomainRuleError('VALIDATION_ERROR', 'تاریخ پایان نمی‌تواند قبل از تاریخ شروع باشد.');
    }

    const account = await this.deps.accounts.getById(input.accountId);
    if (account === null || account.deletedAt !== undefined) {
      throw new DomainRuleError('NOT_FOUND', 'حساب انتخاب‌شده یافت نشد.');
    }

    const normalized = normalizeToIrr(input.amount, input.currency);
    const now = this.clock.nowIso();

    const rule: RecurringTransaction = {
      id: this.ids.nextId(),
      title,
      accountId: account.id,
      type: input.type,
      amount: input.amount,
      currency: input.currency,
      normalizedAmountIrr: normalized.amountIrr,
      frequency: input.frequency,
      startDate: input.startDate,
      nextDueAt: input.startDate,
      reminderDaysBefore: input.reminderDaysBefore,
      autoRecord: input.autoRecord,
      isActive: true,
      occurrenceCount: 0,
      createdAt: now,
      updatedAt: now,
      ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
      ...(input.description !== undefined && input.description.trim().length > 0
        ? { description: input.description.trim() }
        : {}),
      ...(input.endDate !== undefined ? { endDate: input.endDate } : {}),
    };

    await this.deps.recurringTransactions.upsert(rule);
    return rule;
  }

  async updateRule(
    ruleId: EntityId,
    patch: UpdateRecurringRuleInput,
  ): Promise<RecurringTransaction> {
    const existing = await this.deps.recurringTransactions.getById(ruleId);
    if (existing === null || existing.deletedAt !== undefined) {
      throw new DomainRuleError('NOT_FOUND', 'قانون تراکنش دوره‌ای یافت نشد.');
    }

    const nextTitle = patch.title !== undefined ? patch.title.trim() : existing.title;
    if (nextTitle.length === 0) {
      throw new DomainRuleError('VALIDATION_ERROR', 'عنوان تراکنش دوره‌ای الزامی است.');
    }

    const nextAmount = patch.amount ?? existing.amount;
    const nextCurrency = patch.currency ?? existing.currency;
    if (!Number.isSafeInteger(nextAmount) || nextAmount <= 0) {
      throw new DomainRuleError('VALIDATION_ERROR', 'مبلغ باید یک عدد صحیح مثبت باشد.');
    }

    const nextAccountId = patch.accountId ?? existing.accountId;
    const account = await this.deps.accounts.getById(nextAccountId);
    if (account === null || account.deletedAt !== undefined) {
      throw new DomainRuleError('NOT_FOUND', 'حساب انتخاب‌شده یافت نشد.');
    }

    const nextReminderDays = patch.reminderDaysBefore ?? existing.reminderDaysBefore;
    if (!Number.isInteger(nextReminderDays) || nextReminderDays < 0 || nextReminderDays > 30) {
      throw new DomainRuleError('VALIDATION_ERROR', 'تعداد روز یادآوری باید بین ۰ تا ۳۰ باشد.');
    }

    const nextStartDate = patch.startDate ?? existing.startDate;
    const nextEndDate = patch.endDate === null ? undefined : (patch.endDate ?? existing.endDate);
    if (nextEndDate !== undefined && toUtcDayNumber(nextEndDate) < toUtcDayNumber(nextStartDate)) {
      throw new DomainRuleError('VALIDATION_ERROR', 'تاریخ پایان نمی‌تواند قبل از تاریخ شروع باشد.');
    }

    const nextCategoryId = patch.categoryId === null ? undefined : (patch.categoryId ?? existing.categoryId);
    const nextDescription =
      patch.description === null
        ? undefined
        : patch.description !== undefined
          ? patch.description.trim()
          : existing.description;

    const normalized = normalizeToIrr(nextAmount, nextCurrency);
    const {
      categoryId: _oldCat,
      description: _oldDesc,
      endDate: _oldEnd,
      ...base
    } = existing;

    const nextDueAt = patch.nextDueAt ?? existing.nextDueAt;
    const updated: RecurringTransaction = {
      ...base,
      title: nextTitle,
      accountId: nextAccountId,
      type: patch.type ?? existing.type,
      amount: nextAmount,
      currency: nextCurrency,
      normalizedAmountIrr: normalized.amountIrr,
      frequency: patch.frequency ?? existing.frequency,
      startDate: nextStartDate,
      nextDueAt,
      reminderDaysBefore: nextReminderDays,
      autoRecord: patch.autoRecord ?? existing.autoRecord,
      isActive: patch.isActive ?? existing.isActive,
      updatedAt: this.clock.nowIso(),
      ...(nextCategoryId !== undefined ? { categoryId: nextCategoryId } : {}),
      ...(nextDescription !== undefined && nextDescription.length > 0
        ? { description: nextDescription }
        : {}),
      ...(nextEndDate !== undefined ? { endDate: nextEndDate } : {}),
    };

    await this.deps.recurringTransactions.upsert(updated);
    return updated;
  }

  async toggleActive(ruleId: EntityId): Promise<RecurringTransaction> {
    const existing = await this.deps.recurringTransactions.getById(ruleId);
    if (existing === null || existing.deletedAt !== undefined) {
      throw new DomainRuleError('NOT_FOUND', 'قانون تراکنش دوره‌ای یافت نشد.');
    }
    return this.updateRule(ruleId, { isActive: !existing.isActive });
  }

  async softDeleteRule(ruleId: EntityId): Promise<void> {
    const existing = await this.deps.recurringTransactions.getById(ruleId);
    if (existing === null || existing.deletedAt !== undefined) {
      throw new DomainRuleError('NOT_FOUND', 'قانون تراکنش دوره‌ای یافت نشد.');
    }
    await this.deps.recurringTransactions.softDelete(ruleId, this.clock.nowIso());
  }

  /**
   * Records the current scheduled occurrence into the ledger and advances `nextDueAt`.
   * Uses a deterministic `referenceNumber` (`REC:<ruleId>:<YYYY-MM-DD>`) to prevent duplicates.
   */
  async recordOccurrence(ruleId: EntityId): Promise<{
    readonly rule: RecurringTransaction;
    readonly transaction: Transaction | null;
  }> {
    const existing = await this.deps.recurringTransactions.getById(ruleId);
    if (existing === null || existing.deletedAt !== undefined) {
      throw new DomainRuleError('NOT_FOUND', 'قانون تراکنش دوره‌ای یافت نشد.');
    }
    if (isPastEndDate(existing.nextDueAt, existing.endDate)) {
      throw new DomainRuleError('VALIDATION_ERROR', 'این زمان‌بندی به پایان رسیده است.');
    }

    const dueAt = existing.nextDueAt;
    const referenceNumber = buildOccurrenceReference(existing.id, dueAt);
    const txDescription = existing.description
      ? `${existing.title} — ${existing.description}`
      : existing.title;

    let createdTx: Transaction | null = null;
    try {
      createdTx = await this.deps.transactionService.createTransaction({
        accountId: existing.accountId,
        type: existing.type,
        amount: existing.amount,
        currency: existing.currency,
        transactionAt: dueAt,
        description: txDescription,
        referenceNumber,
        source: 'MANUAL',
        actor: 'USER',
        ...(existing.categoryId !== undefined ? { categoryId: existing.categoryId } : {}),
      });
    } catch (err) {
      // Idempotency: if this exact occurrence was already posted, just advance the rule.
      if (!(err instanceof DomainRuleError && err.code === 'DUPLICATE_TRANSACTION')) {
        throw err;
      }
    }

    const nextDueAt = computeNextDueDate(existing.startDate, dueAt, existing.frequency);
    const completed = isPastEndDate(nextDueAt, existing.endDate);
    const updated: RecurringTransaction = {
      ...existing,
      nextDueAt,
      occurrenceCount: createdTx !== null ? existing.occurrenceCount + 1 : existing.occurrenceCount,
      lastProcessedDueAt: dueAt,
      isActive: completed ? false : existing.isActive,
      updatedAt: this.clock.nowIso(),
    };

    await this.deps.recurringTransactions.upsert(updated);
    return { rule: updated, transaction: createdTx };
  }

  /**
   * Skips the current due occurrence without creating a ledger transaction.
   */
  async skipOccurrence(ruleId: EntityId): Promise<RecurringTransaction> {
    const existing = await this.deps.recurringTransactions.getById(ruleId);
    if (existing === null || existing.deletedAt !== undefined) {
      throw new DomainRuleError('NOT_FOUND', 'قانون تراکنش دوره‌ای یافت نشد.');
    }

    const skippedDueAt = existing.nextDueAt;
    const nextDueAt = computeNextDueDate(existing.startDate, skippedDueAt, existing.frequency);
    const completed = isPastEndDate(nextDueAt, existing.endDate);

    const updated: RecurringTransaction = {
      ...existing,
      nextDueAt,
      lastProcessedDueAt: skippedDueAt,
      isActive: completed ? false : existing.isActive,
      updatedAt: this.clock.nowIso(),
    };

    await this.deps.recurringTransactions.upsert(updated);
    return updated;
  }

  /**
   * Automatically posts all due/overdue occurrences for rules with `autoRecord: true`.
   * Caps catch-up per rule at `MAX_AUTO_CATCHUP_OCCURRENCES` to guard against runaway loops.
   */
  async processAutoRecordRules(nowIso?: IsoTimestamp): Promise<{
    readonly postedCount: number;
    readonly affectedRuleCount: number;
  }> {
    const referenceNow = nowIso ?? this.clock.nowIso();
    const rules = await this.deps.recurringTransactions.listAll({ includeDeleted: false });

    let postedCount = 0;
    let affectedRuleCount = 0;

    for (const rule of rules) {
      if (!rule.isActive || !rule.autoRecord) continue;

      let currentRule = rule;
      let postedForRule = 0;

      for (let i = 0; i < MAX_AUTO_CATCHUP_OCCURRENCES; i += 1) {
        const status = evaluateRecurringStatus(currentRule, referenceNow);
        if (!status.isDueNow) break;

        try {
          const result = await this.recordOccurrence(currentRule.id);
          currentRule = result.rule;
          if (result.transaction !== null) {
            postedForRule += 1;
            postedCount += 1;
          }
          if (!currentRule.isActive) break;
        } catch {
          // Skip broken rules (e.g. deleted account) without blocking other rules.
          break;
        }
      }

      if (postedForRule > 0) {
        affectedRuleCount += 1;
      }
    }

    return { postedCount, affectedRuleCount };
  }

  async markNotified(ruleId: EntityId, dueIso: IsoTimestamp): Promise<void> {
    const existing = await this.deps.recurringTransactions.getById(ruleId);
    if (existing === null || existing.deletedAt !== undefined) return;
    if (existing.lastNotifiedForDueAt === dueIso) return;
    await this.deps.recurringTransactions.upsert({
      ...existing,
      lastNotifiedForDueAt: dueIso,
      updatedAt: this.clock.nowIso(),
    });
  }
}
