# Security Architecture

## Privacy Guarantees

- **Zero Financial Upload**: Server routes must never accept or log SMS bodies, transaction descriptions, amounts, balances, full card numbers (PAN), database files, or unencrypted backup payloads.
- **Forbidden Fields Guard**: `packages/security/src/redaction.ts` defines `FORBIDDEN_SERVER_FIELDS` and `redactSensitiveText()` to mask accidental 16-digit PAN sequences before any diagnostic output.
- **No LocalStorage Financial Data**: Web financial records must reside strictly in IndexedDB (Dexie, Phase 4) with Web Crypto protection — never in `localStorage`.
- **No Hardcoded Secrets**: Private Ed25519 license signing keys, database encryption keys, and keystore material are strictly forbidden in source code and client bundles.

## Threat Model Highlights

| Threat | Mitigation |
| --- | --- |
| Compromised server or intercepted API traffic | Financial data never leaves the device; server only handles identity and signed licenses. |
| Stolen/rooted Android device storage | SQLCipher encrypted SQLite with random DB key wrapped by Android Keystore (Phase 4). |
| Weak backup password / offline brute force | `.bmbackup` requires Argon2id memory-hard KDF + unique salt + AES-256-GCM (Phase 6). |
| Accidental duplicate transactions | Reference-number-first deduplication + idempotent `RawSmsMessage.contentHash`. |
| Subscription expiry data lockout | Client verifies Ed25519 license locally; expiration preserves full read access to local data. |
| Sideloaded Android APK permission abuse | Explicit pre-permission rationale dialog; Android 15+ hard-restricted permission guidance. |
