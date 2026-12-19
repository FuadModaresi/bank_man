# Financial Data Model

Defined in `packages/types/src/entities.ts` and validated at runtime in `packages/validation/src/schemas.ts`.

## Entities

- **Bank**: Financial institution entity (distinct from an Account), holding normalized SMS sender identifiers.
- **Account**: User account linked to a Bank (`bankId`), holding zero or more masked `AccountIdentifier` values (`MASKED_CARD`, `MASKED_ACCOUNT`, `MASKED_IBAN`). Full 16-digit PANs are rejected by validation.
- **Transaction**: Core ledger entry using UUID identifiers, integer monetary values (`amount`, `currency: 'IRR' | 'IRT'`), optional `normalizedAmountIrr`, separate `transactionAt` and `receivedAt` ISO 8601 UTC timestamps, `source` (`SMS | MANUAL | FILE`), `confidence`, `transferGroupId`, `smsObservedBalanceIrr`, and soft-delete `deletedAt`.
- **Category**: Income/expense/transfer/refund/fee taxonomy with optional hierarchy (`parentId`).
- **RawSmsMessage**: Local-only record of incoming/historical SMS with `contentHash`, processing status, attempt count, and origin (`LIVE_RECEIVER | INBOX_IMPORT | FILE_IMPORT`).
- **ParserRun**: Immutable record per parsing attempt linking `messageId`, `parserId`, `parserVersion`, confidence score, warnings, errors, and optional `producedTransactionId`.
- **TransactionAudit**: Immutable audit trail for `CREATE | UPDATE | DELETE | RESTORE | REPROCESS`.
- **ImportJob**: Tracks CSV/JSON/SMS inbox/backup import progress and duplicate/failure counts.
- **BackupHistory**: Tracks `.bmbackup` export/import operations and record counts (without keys or passwords).
- **AppSettings**: Singleton configuration (`locale`, `calendarSystem`, `displayCurrency`, `includeRawSmsInBackupByDefault: false`).

## Financial Integrity Rules

1. **Integer-Only Arithmetic**: Floating-point monetary values are prohibited (`Number.isSafeInteger` enforced in `@bank-manager/core` and Zod).
2. **IRR vs IRT Distinction**: `IRR` (Rial) and `IRT` (Toman) are explicitly typed. Canonical base unit is integer `IRR` (`1 IRT = 10 IRR`). Converting IRR to IRT rejects non-multiples of 10 rather than rounding silently.
3. **Timestamps**: Internal storage uses ISO 8601 UTC timestamps. `transactionAt` (financial event time) and `receivedAt` (SMS reception time) are stored separately. Persian (Jalali) calendar formatting happens strictly at the presentation layer (`@bank-manager/ui`).
4. **Transfers Excluded from Cash Flow**: `TRANSFER` rows link via `transferGroupId` and are excluded from income and expense totals.
5. **Refunds & Fees Separated**: `REFUND` is tracked separately from `INCOME`; `FEE` is tracked separately from `EXPENSE`.
6. **Soft-Delete Protection**: Records with `deletedAt` set must not silently reappear when an SMS is reprocessed.
7. **SMS Balances Unverified**: `smsObservedBalanceIrr` and `lastSmsObservedBalanceIrr` must always be labeled as SMS-derived, never as verified bank balances.
8. **Deduplication Priority**: Bank `referenceNumber` + bank code take priority over fallback amount + timestamp fingerprints.

## Schema Changes from Baseline Transaction Contract

The baseline contract provided in the project specification is preserved intact, with the following optional additive fields:
- `normalizedAmountIrr?: number` — canonical IRR integer equivalent for consistent cross-currency reporting.
- `categoryId?: EntityId` — links transaction to a `Category`.
- `deduplicationKey?: string` — deterministic reference-first duplicate-detection fingerprint.
- `smsObservedBalanceIrr?: number` — optional SMS-reported post-transaction balance (explicitly unverified).
