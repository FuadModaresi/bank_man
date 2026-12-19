import { calculateConfidenceScore } from '../confidence';
import {
  detectTransactionType,
  extractLabeledAmount,
  extractLabeledBalanceIrr,
  extractLabeledReference,
  extractMaskedIdentifierHint,
  extractTransactionTimestampIso,
} from '../normalization';
import type { BankParserInput, BankSmsParserStrategy, ParserExecutionResult } from '../types';

/**
 * [SYNTHETIC FIXTURE STRATEGY — NOT A REAL IRANIAN BANK]
 *
 * Demonstrates how each real bank parser strategy will be implemented in isolation once
 * anonymized real bank SMS samples are supplied and verified.
 */
export class SyntheticTemplateBankParser implements BankSmsParserStrategy {
  readonly parserId = 'bank.synthetic_template';
  readonly parserVersion = '1.0.0-synthetic';
  readonly bankCode = 'SYNTH';

  private readonly allowedSenders = new Set(['030000000', 'SYNTHBANK']);

  canHandle(senderNormalized: string, bodyNormalized: string): boolean {
    if (this.allowedSenders.has(senderNormalized)) return true;
    return bodyNormalized.includes('[SYNTH_BANK]');
  }

  parse(input: BankParserInput): ParserExecutionResult {
    const warnings: string[] = [];
    const errors: string[] = [];

    const amountResult = extractLabeledAmount(input.bodyNormalized, ['مبلغ', 'AMOUNT']);
    if (amountResult.warning !== undefined) warnings.push(amountResult.warning);
    if (amountResult.value === undefined) {
      errors.push('Missing valid integer transaction amount.');
    }

    const typeResult = detectTransactionType(input.bodyNormalized);
    if (typeResult.type === undefined) {
      errors.push('Could not determine transaction type (INCOME/EXPENSE/TRANSFER/REFUND/FEE).');
    }

    const balanceResult = extractLabeledBalanceIrr(input.bodyNormalized, ['مانده', 'موجودی', 'BAL']);
    if (balanceResult.warning !== undefined) warnings.push(balanceResult.warning);

    const referenceNumber = extractLabeledReference(input.bodyNormalized, [
      'کد پیگیری',
      'پیگیری',
      'مرجع',
      'REF',
    ]);
    const parsedTimestamp = extractTransactionTimestampIso(input.bodyNormalized);
    const maskedHint = extractMaskedIdentifierHint(input.bodyNormalized);

    if (parsedTimestamp === undefined) {
      warnings.push('No transaction timestamp found in SMS body; keeping receivedAt distinct.');
    }
    if (referenceNumber === undefined) {
      warnings.push('No reference number found; fallback deduplication applies.');
    }

    const hasExplicitCurrency = /(ریال|تومان|IRR|IRT)/i.test(input.bodyNormalized);
    const senderMatched = this.allowedSenders.has(input.senderNormalized);

    const { score, level } = calculateConfidenceScore({
      senderMatched,
      hasAmount: amountResult.value !== undefined,
      hasExplicitCurrency,
      hasTransactionType: typeResult.type !== undefined,
      hasReferenceNumber: referenceNumber !== undefined,
      hasParsedTimestamp: parsedTimestamp !== undefined,
      hasMaskedIdentifier: maskedHint !== undefined,
      warningCount: warnings.length,
    });

    if (errors.length > 0 || amountResult.value === undefined || typeResult.type === undefined) {
      return {
        matched: false,
        parserId: this.parserId,
        parserVersion: this.parserVersion,
        confidence: level,
        confidenceScore: score,
        warnings,
        errors,
      };
    }

    return {
      matched: true,
      parserId: this.parserId,
      parserVersion: this.parserVersion,
      confidence: level,
      confidenceScore: score,
      warnings,
      errors,
      parsed: {
        bankCode: this.bankCode,
        type: typeResult.type,
        amount: amountResult.value.amount,
        currency: amountResult.value.currency,
        ...(parsedTimestamp !== undefined ? { transactionAt: parsedTimestamp } : {}),
        ...(referenceNumber !== undefined ? { referenceNumber } : {}),
        ...(balanceResult.balanceIrr !== undefined
          ? { observedBalanceIrr: balanceResult.balanceIrr }
          : {}),
        ...(maskedHint !== undefined ? { maskedAccountOrCard: maskedHint } : {}),
      },
    };
  }
}
