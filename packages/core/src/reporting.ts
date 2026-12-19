import type { Account, EntityId, Transaction, TransactionType } from '@bank-manager/types';
import { calculateCashFlowIrr, type CashFlowSummaryIrr } from './accounting';
import { normalizeToIrr } from './money';

export interface MonthlyCashFlowRow extends CashFlowSummaryIrr {
  readonly monthKey: string;
  readonly activeTransactionCount: number;
}

export interface CategoryAggregateRow {
  readonly categoryId: EntityId | 'UNCATEGORIZED';
  readonly type: Exclude<TransactionType, 'TRANSFER'>;
  readonly totalAmountIrr: number;
  readonly transactionCount: number;
}

export interface AccountOverviewRow {
  readonly accountId: EntityId;
  readonly bankId: EntityId;
  readonly title: string;
  readonly isDisabled: boolean;
  readonly cashFlowSummary: CashFlowSummaryIrr;
  readonly activeTransactionCount: number;
  /** Always explicitly unverified — derived from SMS text only, never a live bank API balance. */
  readonly smsObservedBalanceIrr?: number;
  readonly isVerifiedBankBalance: false;
}

function getAmountIrr(tx: Transaction): number {
  return tx.normalizedAmountIrr !== undefined
    ? tx.normalizedAmountIrr
    : normalizeToIrr(tx.amount, tx.currency).amountIrr;
}

/**
 * Aggregates transactions into monthly cash-flow buckets.
 * Presentation layers can pass a Jalali month key extractor without changing core ISO storage.
 */
export function summarizeByMonthIrr(
  transactions: readonly Transaction[],
  monthKeyExtractor: (isoTimestamp: string) => string = (iso) => iso.slice(0, 7),
): MonthlyCashFlowRow[] {
  const buckets = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    if (tx.deletedAt !== undefined) continue;
    const key = monthKeyExtractor(tx.transactionAt);
    const list = buckets.get(key) ?? [];
    list.push(tx);
    buckets.set(key, list);
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, items]) => ({
      monthKey,
      activeTransactionCount: items.length,
      ...calculateCashFlowIrr(items),
    }));
}

/**
 * Aggregates active non-transfer transactions by category and transaction type.
 */
export function summarizeByCategoryIrr(
  transactions: readonly Transaction[],
): CategoryAggregateRow[] {
  const map = new Map<string, CategoryAggregateRow>();

  for (const tx of transactions) {
    if (tx.deletedAt !== undefined || tx.type === 'TRANSFER') continue;
    const categoryId = tx.categoryId ?? 'UNCATEGORIZED';
    const key = `${categoryId}::${tx.type}`;
    const existing = map.get(key);
    const amountIrr = getAmountIrr(tx);

    if (existing === undefined) {
      map.set(key, {
        categoryId,
        type: tx.type,
        totalAmountIrr: amountIrr,
        transactionCount: 1,
      });
    } else {
      map.set(key, {
        ...existing,
        totalAmountIrr: existing.totalAmountIrr + amountIrr,
        transactionCount: existing.transactionCount + 1,
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => b.totalAmountIrr - a.totalAmountIrr);
}

/**
 * Computes per-account ledger summaries while strictly flagging SMS-derived balances as unverified.
 */
export function summarizeAccounts(
  accounts: readonly Account[],
  transactions: readonly Transaction[],
): AccountOverviewRow[] {
  const txByAccount = new Map<EntityId, Transaction[]>();
  for (const tx of transactions) {
    if (tx.deletedAt !== undefined) continue;
    const list = txByAccount.get(tx.accountId) ?? [];
    list.push(tx);
    txByAccount.set(tx.accountId, list);
  }

  return accounts
    .filter((acc) => acc.deletedAt === undefined)
    .map((acc) => {
      const accTx = txByAccount.get(acc.id) ?? [];
      return {
        accountId: acc.id,
        bankId: acc.bankId,
        title: acc.title,
        isDisabled: acc.isDisabled,
        cashFlowSummary: calculateCashFlowIrr(accTx),
        activeTransactionCount: accTx.length,
        ...(acc.lastSmsObservedBalanceIrr !== undefined
          ? { smsObservedBalanceIrr: acc.lastSmsObservedBalanceIrr }
          : {}),
        isVerifiedBankBalance: false,
      };
    });
}
