export type CoreErrorCode =
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'DUPLICATE_TRANSACTION'
  | 'DELETED_SMS_SUPPRESSED'
  | 'ENTITLEMENT_LIMIT_REACHED'
  | 'INVALID_TRANSFER'
  | 'CATEGORY_CYCLE'
  | 'SYSTEM_CATEGORY_PROTECTED'
  | 'UNMASKED_CARD_FORBIDDEN';

export class DomainRuleError extends Error {
  constructor(
    public readonly code: CoreErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'DomainRuleError';
  }
}
