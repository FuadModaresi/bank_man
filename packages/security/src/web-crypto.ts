/**
 * Web Crypto API AES-256-GCM protection helper for sensitive local IndexedDB fields.
 *
 * Browser limitation (documented in docs/ENCRYPTION.md):
 * Unlike Android Keystore (hardware TEE/StrongBox), browsers do not provide hardware-isolated
 * per-app key storage. Keys generated with `extractable: false` and stored inside IndexedDB
 * prevent accidental export via JS APIs, while full device-compromise resistance requires
 * user-password-derived encryption (`.bmbackup` Argon2id + AES-256-GCM in Phase 6).
 */

export interface EncryptedFieldEnvelope {
  readonly alg: 'AES-256-GCM';
  readonly v: 1;
  readonly ivBase64: string;
  readonly ciphertextBase64: string;
}

const IV_LENGTH_BYTES = 12;
const TAG_LENGTH_BITS = 128;

function getSubtleCrypto(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (subtle === undefined) {
    throw new Error('Web Crypto SubtleCrypto API is unavailable in this environment.');
  }
  return subtle;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const val = bytes[i];
    if (val !== undefined) {
      binary += String.fromCharCode(val);
    }
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Generates a 256-bit AES-GCM CryptoKey.
 * Defaults to `extractable: false` so key material cannot be read back out by JS.
 */
export async function generateLocalAesGcmKey(extractable = false): Promise<CryptoKey> {
  return getSubtleCrypto().generateKey(
    { name: 'AES-GCM', length: 256 },
    extractable,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptSensitiveField(
  key: CryptoKey,
  plaintext: string,
  associatedData?: string,
): Promise<EncryptedFieldEnvelope> {
  const ivBuffer = new ArrayBuffer(IV_LENGTH_BYTES);
  const iv = new Uint8Array(ivBuffer);
  globalThis.crypto.getRandomValues(iv);

  const encoded = new TextEncoder().encode(plaintext);
  const params: AesGcmParams = {
    name: 'AES-GCM',
    iv,
    tagLength: TAG_LENGTH_BITS,
    ...(associatedData !== undefined
      ? { additionalData: new TextEncoder().encode(associatedData) }
      : {}),
  };

  const encrypted = await getSubtleCrypto().encrypt(params, key, encoded);

  return {
    alg: 'AES-256-GCM',
    v: 1,
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(encrypted)),
  };
}

export async function decryptSensitiveField(
  key: CryptoKey,
  envelope: EncryptedFieldEnvelope,
  associatedData?: string,
): Promise<string> {
  if (envelope.alg !== 'AES-256-GCM' || envelope.v !== 1) {
    throw new Error('Unsupported encrypted field envelope format.');
  }

  const iv = base64ToBytes(envelope.ivBase64);
  const ciphertext = base64ToBytes(envelope.ciphertextBase64);
  const params: AesGcmParams = {
    name: 'AES-GCM',
    iv,
    tagLength: TAG_LENGTH_BITS,
    ...(associatedData !== undefined
      ? { additionalData: new TextEncoder().encode(associatedData) }
      : {}),
  };

  const decrypted = await getSubtleCrypto().decrypt(params, key, ciphertext);
  return new TextDecoder().decode(decrypted);
}
