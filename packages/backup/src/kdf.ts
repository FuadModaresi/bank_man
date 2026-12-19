import { argon2id } from 'hash-wasm';
import type { BackupKeyDerivationProvider } from '@bank-manager/security';

export interface Argon2idCostConfig {
  readonly memoryKiB: number;
  readonly iterations: number;
  readonly parallelism: number;
}

/** OWASP-compliant default production parameters for portable `.bmbackup` files. */
export const DEFAULT_PRODUCTION_ARGON2ID_PARAMS: Argon2idCostConfig = {
  memoryKiB: 65536,
  iterations: 3,
  parallelism: 1,
};

/** Minimum accepted parameters during backup validation (blocks weakened archives). */
export const MINIMUM_ARGON2ID_PARAMS: Argon2idCostConfig = {
  memoryKiB: 19456,
  iterations: 2,
  parallelism: 1,
};

/**
 * Real WebAssembly Argon2id key derivation provider powered by `hash-wasm`.
 * Never silently downgrades to PBKDF2 or plain hashing.
 */
export class HashWasmArgon2idProvider implements BackupKeyDerivationProvider {
  readonly algorithm = 'Argon2id' as const;

  async deriveKey(
    password: string,
    salt: Uint8Array,
    params: Argon2idCostConfig,
  ): Promise<Uint8Array> {
    if (password.length === 0) {
      throw new Error('Backup password must not be empty.');
    }
    if (salt.byteLength < 16) {
      throw new Error('Argon2id salt must be at least 16 bytes.');
    }
    if (
      params.memoryKiB < MINIMUM_ARGON2ID_PARAMS.memoryKiB ||
      params.iterations < MINIMUM_ARGON2ID_PARAMS.iterations ||
      params.parallelism < MINIMUM_ARGON2ID_PARAMS.parallelism
    ) {
      throw new Error('Argon2id parameters fall below the minimum security floor.');
    }

    return argon2id({
      password,
      salt,
      parallelism: params.parallelism,
      iterations: params.iterations,
      memorySize: params.memoryKiB,
      hashLength: 32,
      outputType: 'binary',
    });
  }
}
