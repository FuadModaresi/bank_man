export interface DeduplicationInput {
  readonly bankCode?: string;
  readonly referenceNumber?: string;
  readonly amountIrr: number;
  readonly transactionAtMinuteIso: string;
}

export interface DuplicateMatchResult {
  readonly isDuplicate: boolean;
  readonly reason?: 'REFERENCE_MATCH' | 'FALLBACK_AMOUNT_TIME_MATCH';
  readonly fingerprint: string;
}

/**
 * Deduplication rule contract prioritizing bank reference numbers over amount+timestamp alone.
 */
export function buildDeduplicationFingerprint(input: DeduplicationInput): string {
  const bankPart = input.bankCode ?? 'UNKNOWN_BANK';
  if (input.referenceNumber !== undefined && input.referenceNumber.trim().length > 0) {
    return `REF:${bankPart}:${input.referenceNumber.trim().toUpperCase()}`;
  }
  return `FALLBACK:${bankPart}:${String(input.amountIrr)}:${input.transactionAtMinuteIso}`;
}

/**
 * Compares a candidate parsed transaction against existing fingerprints.
 * Reference-number matches always take priority over fallback amount+timestamp collisions.
 */
export function detectDuplicateCandidate(
  candidate: DeduplicationInput,
  existingKeys: ReadonlySet<string>,
): DuplicateMatchResult {
  const fingerprint = buildDeduplicationFingerprint(candidate);
  if (existingKeys.has(fingerprint)) {
    const isRef =
      candidate.referenceNumber !== undefined && candidate.referenceNumber.trim().length > 0;
    return {
      isDuplicate: true,
      reason: isRef ? 'REFERENCE_MATCH' : 'FALLBACK_AMOUNT_TIME_MATCH',
      fingerprint,
    };
  }
  return {
    isDuplicate: false,
    fingerprint,
  };
}
