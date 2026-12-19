import type { ConfidenceLevel } from '@bank-manager/types';

export interface ConfidenceFactors {
  readonly senderMatched: boolean;
  readonly hasAmount: boolean;
  readonly hasExplicitCurrency: boolean;
  readonly hasTransactionType: boolean;
  readonly hasReferenceNumber: boolean;
  readonly hasParsedTimestamp: boolean;
  readonly hasMaskedIdentifier: boolean;
  readonly warningCount: number;
}

export function scoreToConfidenceLevel(score: number): ConfidenceLevel {
  if (score >= 0.85) return 'HIGH';
  if (score >= 0.6) return 'MEDIUM';
  return 'LOW';
}

/**
 * Computes a deterministic confidence score in [0.0, 1.0] based on extracted evidence quality.
 */
export function calculateConfidenceScore(factors: ConfidenceFactors): {
  readonly score: number;
  readonly level: ConfidenceLevel;
} {
  let score = 0;
  if (factors.senderMatched) score += 0.2;
  if (factors.hasAmount) score += 0.25;
  if (factors.hasExplicitCurrency) score += 0.1;
  if (factors.hasTransactionType) score += 0.15;
  if (factors.hasReferenceNumber) score += 0.15;
  if (factors.hasParsedTimestamp) score += 0.1;
  if (factors.hasMaskedIdentifier) score += 0.05;

  const penalty = Math.min(0.4, factors.warningCount * 0.1);
  const clamped = Math.max(0, Math.min(1, Number((score - penalty).toFixed(2))));

  return {
    score: clamped,
    level: scoreToConfidenceLevel(clamped),
  };
}
