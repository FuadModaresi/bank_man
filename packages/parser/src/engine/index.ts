import type {
  EntityId,
  IsoTimestamp,
  ParserRun,
  RawSmsMessage,
  RawSmsRepository,
  SmsProcessingStatus,
} from '@bank-manager/types';
import { normalizeSender, normalizeSmsBody } from '../normalization';
import type { BankSmsParserStrategy, ParserExecutionResult } from '../types';

export const PARSER_ENGINE_VERSION = '0.5.0';

export class ParserEngine {
  constructor(private readonly strategies: readonly BankSmsParserStrategy[] = []) {}

  parse(senderRaw: string, bodyRaw: string, receivedAt: IsoTimestamp): ParserExecutionResult {
    const senderNormalized = normalizeSender(senderRaw);
    const bodyNormalized = normalizeSmsBody(bodyRaw);

    for (const strategy of this.strategies) {
      if (strategy.canHandle(senderNormalized, bodyNormalized)) {
        try {
          return strategy.parse({
            senderNormalized,
            bodyNormalized,
            receivedAt,
          });
        } catch (err) {
          return {
            matched: false,
            parserId: strategy.parserId,
            parserVersion: strategy.parserVersion,
            warnings: [],
            errors: [err instanceof Error ? err.message : 'Unexpected parser strategy error.'],
          };
        }
      }
    }

    return {
      matched: false,
      parserId: 'engine.unmatched',
      parserVersion: PARSER_ENGINE_VERSION,
      warnings: ['No registered bank strategy matched this message. Original SMS preserved.'],
      errors: [],
    };
  }
}

export interface ProcessRawSmsResult {
  readonly run: ParserRun;
  readonly execution: ParserExecutionResult;
  readonly nextStatus: SmsProcessingStatus;
}

/**
 * Coordinates safe execution of `ParserEngine` against a persisted `RawSmsMessage`.
 * Never deletes or mutates the original SMS text on parse failure or low confidence.
 */
export async function executeParserAndRecordRun(params: {
  readonly engine: ParserEngine;
  readonly message: RawSmsMessage;
  readonly rawSmsRepository: RawSmsRepository;
  readonly runId: EntityId;
  readonly executedAt: IsoTimestamp;
  readonly producedTransactionId?: EntityId;
}): Promise<ProcessRawSmsResult> {
  const execution = params.engine.parse(
    params.message.senderRaw,
    params.message.body,
    params.message.receivedAt,
  );

  let runStatus: ParserRun['status'];
  let nextStatus: SmsProcessingStatus;

  if (execution.errors.length > 0 && !execution.matched) {
    runStatus = 'ERROR';
    nextStatus = 'FAILED';
  } else if (!execution.matched) {
    runStatus = 'NO_MATCH';
    nextStatus = 'NEEDS_REVIEW';
  } else if (execution.confidence === 'LOW') {
    runStatus = 'PARTIAL';
    nextStatus = 'NEEDS_REVIEW';
  } else {
    runStatus = 'SUCCESS';
    nextStatus = execution.warnings.length > 0 ? 'NEEDS_REVIEW' : 'PARSED';
  }

  const run: ParserRun = {
    id: params.runId,
    messageId: params.message.id,
    parserId: execution.parserId,
    parserVersion: execution.parserVersion,
    status: runStatus,
    warnings: execution.warnings,
    errors: execution.errors,
    executedAt: params.executedAt,
    ...(execution.confidence !== undefined ? { confidence: execution.confidence } : {}),
    ...(execution.confidenceScore !== undefined
      ? { confidenceScore: execution.confidenceScore }
      : {}),
    ...(params.producedTransactionId !== undefined
      ? { producedTransactionId: params.producedTransactionId }
      : {}),
  };

  await params.rawSmsRepository.recordParserRun(run, nextStatus);
  return { run, execution, nextStatus };
}
