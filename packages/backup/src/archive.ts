import { backupHeaderSchema } from '@bank-manager/validation';
import type { BackupKeyDerivationProvider } from '@bank-manager/security';
import {
  BMBACKUP_FORMAT_ID,
  BMBACKUP_FORMAT_VERSION,
  type BmBackupHeader,
  type BmBackupPayload,
} from './format';
import {
  DEFAULT_PRODUCTION_ARGON2ID_PARAMS,
  HashWasmArgon2idProvider,
  type Argon2idCostConfig,
} from './kdf';
import { validateBackupPayload } from './validator';
import type { BackupValidationReport } from './format';

export interface BmBackupArchive {
  readonly header: BmBackupHeader;
  readonly ciphertextBase64: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    if (b !== undefined) binary += String.fromCharCode(b);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function serializeHeaderAad(header: BmBackupHeader): Uint8Array<ArrayBuffer> {
  const json = JSON.stringify({
    format: header.format,
    formatVersion: header.formatVersion,
    createdAt: header.createdAt,
    kdf: header.kdf,
    cipher: header.cipher,
    includesRawSms: header.includesRawSms,
  });
  const encoded = new TextEncoder().encode(json);
  const buffer = new ArrayBuffer(encoded.byteLength);
  const out = new Uint8Array(buffer);
  out.set(encoded);
  return out;
}

async function importAesKey(rawKey: Uint8Array): Promise<CryptoKey> {
  const buffer = new ArrayBuffer(rawKey.byteLength);
  new Uint8Array(buffer).set(rawKey);
  return globalThis.crypto.subtle.importKey('raw', buffer, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

export interface EncryptBackupOptions {
  readonly password: string;
  readonly payload: BmBackupPayload;
  readonly includesRawSms?: boolean;
  readonly createdAt?: string;
  readonly kdfParams?: Argon2idCostConfig;
  readonly kdfProvider?: BackupKeyDerivationProvider;
}

/**
 * Creates an encrypted, authenticated `.bmbackup` archive using Argon2id + AES-256-GCM.
 * The header is bound as Associated Authenticated Data (AAD) so tampering invalidates decryption.
 */
export async function encryptBmBackupArchive(
  options: EncryptBackupOptions,
): Promise<BmBackupArchive> {
  if (options.password.trim().length < 8) {
    throw new Error('Backup password must be at least 8 characters long.');
  }

  const includesRawSms = options.includesRawSms ?? false;
  const sanitisedPayload: BmBackupPayload = includesRawSms
    ? options.payload
    : {
        banks: options.payload.banks,
        accounts: options.payload.accounts,
        transactions: options.payload.transactions,
        categories: options.payload.categories,
        transactionAudits: options.payload.transactionAudits,
        appSettings: options.payload.appSettings,
      };

  const saltBuffer = new ArrayBuffer(16);
  const salt = new Uint8Array(saltBuffer);
  globalThis.crypto.getRandomValues(salt);

  const nonceBuffer = new ArrayBuffer(12);
  const nonce = new Uint8Array(nonceBuffer);
  globalThis.crypto.getRandomValues(nonce);

  const kdfParams = options.kdfParams ?? DEFAULT_PRODUCTION_ARGON2ID_PARAMS;
  const kdfProvider = options.kdfProvider ?? new HashWasmArgon2idProvider();
  const derivedKey = await kdfProvider.deriveKey(options.password, salt, kdfParams);

  const header: BmBackupHeader = {
    format: BMBACKUP_FORMAT_ID,
    formatVersion: BMBACKUP_FORMAT_VERSION,
    createdAt: options.createdAt ?? new Date().toISOString(),
    kdf: {
      algorithm: 'Argon2id',
      memoryKiB: kdfParams.memoryKiB,
      iterations: kdfParams.iterations,
      parallelism: kdfParams.parallelism,
      saltBase64: bytesToBase64(salt),
    },
    cipher: {
      algorithm: 'AES-256-GCM',
      nonceBase64: bytesToBase64(nonce),
      tagLengthBits: 128,
    },
    includesRawSms,
  };

  // Validate plaintext before encrypting so we never emit corrupt or secret-bearing archives.
  const precheck = validateBackupPayload(sanitisedPayload, header.formatVersion);
  if (!precheck.report.valid) {
    throw new Error(`Backup pre-export validation failed: ${precheck.report.errors.join('; ')}`);
  }

  const aesKey = await importAesKey(derivedKey);
  derivedKey.fill(0);

  const plaintext = new TextEncoder().encode(JSON.stringify(sanitisedPayload));
  const encrypted = await globalThis.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: nonce,
      additionalData: serializeHeaderAad(header),
      tagLength: 128,
    },
    aesKey,
    plaintext,
  );

  return {
    header,
    ciphertextBase64: bytesToBase64(new Uint8Array(encrypted)),
  };
}

export async function decryptAndValidateBmBackup(
  archiveJsonOrObject: string | BmBackupArchive,
  password: string,
  kdfProvider: BackupKeyDerivationProvider = new HashWasmArgon2idProvider(),
): Promise<{ readonly report: BackupValidationReport; readonly payload?: BmBackupPayload; readonly header?: BmBackupHeader }> {
  let parsedEnvelope: unknown;
  try {
    parsedEnvelope =
      typeof archiveJsonOrObject === 'string'
        ? JSON.parse(archiveJsonOrObject)
        : archiveJsonOrObject;
  } catch {
    return {
      report: { valid: false, errors: ['Invalid JSON structure in .bmbackup file.'], warnings: [] },
    };
  }

  if (parsedEnvelope === null || typeof parsedEnvelope !== 'object') {
    return {
      report: { valid: false, errors: ['Backup archive root must be an object.'], warnings: [] },
    };
  }

  const envObj = parsedEnvelope as Record<string, unknown>;
  const headerResult = backupHeaderSchema.safeParse(envObj['header']);
  if (!headerResult.success) {
    return {
      report: {
        valid: false,
        errors: [`Invalid .bmbackup header: ${headerResult.error.issues[0]?.message ?? 'unknown'}`],
        warnings: [],
      },
    };
  }

  const ciphertextBase64 = envObj['ciphertextBase64'];
  if (typeof ciphertextBase64 !== 'string' || ciphertextBase64.length === 0) {
    return {
      report: { valid: false, errors: ['Missing encrypted payload ciphertext.'], warnings: [] },
    };
  }

  const header = headerResult.data as BmBackupHeader;
  const salt = base64ToBytes(header.kdf.saltBase64);
  const nonce = base64ToBytes(header.cipher.nonceBase64);
  const ciphertext = base64ToBytes(ciphertextBase64);

  let decryptedBytes: ArrayBuffer;
  try {
    const derivedKey = await kdfProvider.deriveKey(password, salt, {
      memoryKiB: header.kdf.memoryKiB,
      iterations: header.kdf.iterations,
      parallelism: header.kdf.parallelism,
    });
    const aesKey = await importAesKey(derivedKey);
    derivedKey.fill(0);

    decryptedBytes = await globalThis.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: nonce,
        additionalData: serializeHeaderAad(header),
        tagLength: header.cipher.tagLengthBits,
      },
      aesKey,
      ciphertext,
    );
  } catch {
    return {
      header,
      report: {
        valid: false,
        formatVersion: header.formatVersion,
        errors: ['Backup decryption failed (wrong password or tampered archive/header).'],
        warnings: [],
      },
    };
  }

  let payloadObj: unknown;
  try {
    payloadObj = JSON.parse(new TextDecoder().decode(decryptedBytes));
  } catch {
    return {
      header,
      report: {
        valid: false,
        formatVersion: header.formatVersion,
        errors: ['Decrypted payload is not valid JSON.'],
        warnings: [],
      },
    };
  }

  const validation = validateBackupPayload(payloadObj, header.formatVersion);
  return {
    header,
    report: validation.report,
    ...(validation.payload !== undefined ? { payload: validation.payload } : {}),
  };
}

export function serializeBmBackupArchive(archive: BmBackupArchive): string {
  return JSON.stringify(archive, null, 2);
}
