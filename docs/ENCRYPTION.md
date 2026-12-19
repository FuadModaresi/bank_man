# Encryption & Key Management Design

## Android Local Database (Phase 4)

- **Engine**: SQLite encrypted with SQLCipher-compatible native library.
- **Database Key**: Cryptographically random 256-bit key generated on first launch.
- **Key Protection**: Wrapped/encrypted using a hardware-backed (when available) master key managed by **Android Keystore** via `AndroidKeyStoreManager`.
- **Storage Rule**: Plaintext database keys must NEVER be written to `SharedPreferences`, source code, logs, or ordinary files.
- **Device-Bound Limitation**: Keys inside Android Keystore are non-exportable and bound to the originating device. Device migration or OS factory reset requires restoring from a portable `.bmbackup` file encrypted with the user's backup password.

## Web Local Database (Phase 4)

- **Engine**: IndexedDB via Dexie with explicit schema versions and transactional writes.
- **Protection**: Sensitive fields protected via **Web Crypto API** (AES-256-GCM). Note that browser-managed IndexedDB does not have hardware keystore parity with Android Keystore; this trade-off must be clearly disclosed in the web Security settings view.

## Backup Encryption (Phase 6)

- **Completely separate key** from the device database key (database key is never exported).
- **KDF**: Argon2id (`memoryKiB >= 19456`, `iterations >= 2`, `parallelism >= 1`, unique CSPRNG salt).
- **Cipher**: AES-256-GCM with unique 96-bit nonce and 128-bit authentication tag.
- **No Silent Downgrade**: If a target runtime lacks Argon2id support (e.g., missing WASM module), backup encryption must fail loudly and propose a verified WASM Argon2id library — never silently substitute plain hashing or weak PBKDF2.
