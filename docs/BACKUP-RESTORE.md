# Encrypted Backup & Restore (`.bmbackup`)

Contract types live in `packages/backup/src/format.ts` and Zod validation lives in `packages/validation/src/schemas.ts`.

## Format Overview (Version `1.0.0`)

A `.bmbackup` archive contains:
1. **Versioned Header (`BmBackupHeader`)**: `format: "bmbackup"`, `formatVersion: "1.0.0"`, `createdAt`, Argon2id parameters (`memoryKiB`, `iterations`, `parallelism`, `saltBase64`), AES-256-GCM parameters (`nonceBase64`, `tagLengthBits: 128`), and `includesRawSms`.
2. **Authenticated Ciphertext (`BmBackupPayload`)**: JSON serialized and encrypted with the Argon2id-derived key and AES-256-GCM (header bound as Associated Authenticated Data / AAD in Phase 6).

## Included vs Excluded Data

- **Included**: `banks`, `accounts`, `transactions`, `categories`, `transactionAudits`, `appSettings`.
- **Optional (disabled by default)**: `rawSmsMessages` (explicit user opt-in required).
- **Strictly Forbidden**: Android Keystore keys, device database encryption key, auth/login tokens, backup password, private license signing keys.

## Restore Modes

1. **REPLACE**: Atomically replaces active local database after full validation.
2. **MERGE**: Merges records by stable UUID without overwriting newer local edits or resurrecting soft-deleted transactions without audit entries.

## Atomic Validation Strategy

1. Parse and validate `BmBackupHeader` against `backupHeaderSchema`.
2. Derive key via Argon2id using header parameters and user-entered password.
3. Decrypt and authenticate ciphertext (fail immediately on tag mismatch).
4. Validate every entity in `BmBackupPayload` against Zod schemas and foreign-key integrity (`account.bankId`, `transaction.accountId`).
5. Populate a **temporary staging database/store**.
6. Only after staging succeeds completely, perform an **atomic swap** (or transactional merge). Never destroy the active database before validation completes.
