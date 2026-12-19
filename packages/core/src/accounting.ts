import type { Transaction } from '@bank-manager/types';
import { normalizeToIrr } from './money';

export interface CashFlowSummaryIrr {
  readonly totalIncomeIrr: number;
  readonly totalRefundIrr: number;
  readonly totalExpenseIrr: number;
  readonly totalFeeIrr: number;
  readonly netCashFlowIrr: number;
  /** Excluded from income and expense totals by financial integrity rule. */
  readonly excludedTransferLegCount: number;
  /** Excluded soft-deleted records. */
  readonly excludedDeletedCount: number;
}

/**
 * Pure accounting reducer enforcing core financial integrity invariants:
 * - Soft-deleted transactions are ignored.
 * - Internal TRANSFER transactions never inflate income or expense totals.
 * - REFUND is tracked distinctly from ordinary INCOME.
 * - FEE is tracked distinctly from ordinary EXPENSE.
 * - All arithmetic uses safe integers in canonical IRR units.
 */
export function calculateCashFlowIrr(transactions: readonly Transaction[]): CashFlowSummaryIrr {
  let totalIncomeIrr = 0;
  let totalRefundIrr = 0;
  let totalExpenseIrr = 0;
  let totalFeeIrr = 0;
  let excludedTransferLegCount = 0;
  let excludedDeletedCount = 0;

  for (const tx of transactions) {
    if (tx.deletedAt !== undefined) {
      excludedDeletedCount += 1;
      continue;
    }

    const amountIrr =
      tx.normalizedAmountIrr !== undefined
        ? tx.normalizedAmountIrr
        : normalizeToIrr(tx.amount, tx.currency).amountIrr;

    switch (tx.type) {
      case 'INCOME':
        totalIncomeIrr += amountIrr;
        break;
      case 'REFUND':
        totalRefundIrr += amountIrr;
        break;
      case 'EXPENSE':
        totalExpenseIrr += amountIrr;
        break;
      case 'FEE':
        totalFeeIrr += amountIrr;
        break;
      case 'TRANSFER':
        excludedTransferLegCount += 1;
        break;
    }
  }

  const netCashFlowIrr = totalIncomeIrr + totalRefundIrr - totalExpenseIrr - totalFeeIrr;

  return {
    totalIncomeIrr,
    totalRefundIrr,
    totalExpenseIrr,
    totalFeeIrr,
    netCashFlowIrr,
    excludedTransferLegCount,
    excludedDeletedCount,
  };
}
