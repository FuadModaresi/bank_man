import type { LicenseVerificationResult, SignedLicenseEnvelope } from '@bank-manager/types';

/**
 * Interface for offline Ed25519 license signature verification using a pinned public key.
 * Implementation lands in Phase 8.
 */
export interface LicenseVerifier {
  verify(envelope: SignedLicenseEnvelope, nowIso: string): Promise<LicenseVerificationResult>;
}

/**
 * Contract for password-based key derivation (Argon2id required for `.bmbackup`).
 * Never silently substitute weaker KDFs (e.g., plain SHA-256 or low-round PBKDF2).
 */
export interface BackupKeyDerivationProvider {
  readonly algorithm: 'Argon2id';
  deriveKey(
    password: string,
    salt: Uint8Array,
    params: {
      readonly memoryKiB: number;
      readonly iterations: number;
      readonly parallelism: number;
    },
  ): Promise<Uint8Array>;
}
