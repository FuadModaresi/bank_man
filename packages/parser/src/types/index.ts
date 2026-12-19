import type {
  ConfidenceLevel,
  CurrencyCode,
  IsoTimestamp,
  TransactionType,
} from '@bank-manager/types';

export interface ParsedTransactionDraft {
  readonly bankCode?: string;
  readonly type: TransactionType;
  readonly amount: number;
  readonly currency: CurrencyCode;
  readonly transactionAt?: IsoTimestamp;
  readonly referenceNumber?: string;
  readonly observedBalanceIrr?: number;
  readonly maskedAccountOrCard?: string;
  readonly description?: string;
}

export interface ParserExecutionResult {
  readonly matched: boolean;
  readonly parserId: string;
  readonly parserVersion: string;
  readonly parsed?: ParsedTransactionDraft;
  readonly confidence?: ConfidenceLevel;
  readonly confidenceScore?: number;
  readonly warnings: readonly string[];
  readonly errors: readonly string[];
}

export interface BankParserInput {
  readonly senderNormalized: string;
  readonly bodyNormalized: string;
  readonly receivedAt: IsoTimestamp;
}

/** Strategy interface implemented separately per bank in Phase 5. */
export interface BankSmsParserStrategy {
  readonly parserId: string;
  readonly parserVersion: string;
  readonly bankCode: string;
  canHandle(senderNormalized: string, bodyNormalized: string): boolean;
  parse(input: BankParserInput): ParserExecutionResult;
}
