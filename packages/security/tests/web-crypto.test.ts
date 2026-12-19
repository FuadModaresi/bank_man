import { describe, expect, it } from 'vitest';
import {
  decryptSensitiveField,
  encryptSensitiveField,
  generateLocalAesGcmKey,
} from '../src/web-crypto';

describe('Web Crypto AES-256-GCM field protection', () => {
  it('encrypts and decrypts Persian text with unique nonces and AAD binding', async () => {
    const key = await generateLocalAesGcmKey(false);
    expect(key.extractable).toBe(false);

    const sample = 'شرح تراکنش آزمایشی برای تست رمزنگاری محلی';
    const e1 = await encryptSensitiveField(key, sample, 'tx:1');
    const e2 = await encryptSensitiveField(key, sample, 'tx:1');

    expect(e1.ivBase64).not.toBe(e2.ivBase64);
    expect(e1.ciphertextBase64).not.toBe(e2.ciphertextBase64);

    const decrypted = await decryptSensitiveField(key, e1, 'tx:1');
    expect(decrypted).toBe(sample);

    // Wrong associated data MUST fail authentication
    await expect(decryptSensitiveField(key, e1, 'tx:2')).rejects.toThrow();
  });

  it('rejects tampered ciphertext', async () => {
    const key = await generateLocalAesGcmKey(false);
    const env = await encryptSensitiveField(key, 'synthetic-payload');
    const flipped =
      env.ciphertextBase64.slice(0, -2) +
      (env.ciphertextBase64.slice(-2) === 'AA' ? 'BB' : 'AA');

    await expect(
      decryptSensitiveField(key, { ...env, ciphertextBase64: flipped }),
    ).rejects.toThrow();
  });
});
