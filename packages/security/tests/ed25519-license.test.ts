import { describe, expect, it } from 'vitest';
import type { PinnedLicensePublicKey, SignedLicenseEnvelope, SignedLicensePayload } from '@bank-manager/types';
import { WebCryptoEd25519LicenseVerifier } from '../src/ed25519-license';

function bytesToBase64(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < view.byteLength; i += 1) {
    binary += String.fromCharCode(view[i] ?? 0);
  }
  return btoa(binary);
}

async function createTestEd25519KeyPair(): Promise<{
  readonly privateKey: CryptoKey;
  readonly pinnedPublicKey: PinnedLicensePublicKey;
}> {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const spki = await crypto.subtle.exportKey('spki', pair.publicKey);
  const base64 = bytesToBase64(spki);
  return {
    privateKey: pair.privateKey,
    pinnedPublicKey: {
      keyId: 'test-ed25519-key-1',
      algorithm: 'Ed25519',
      publicKeySpkiBase64: base64,
      ephemeralDevKey: true,
    },
  };
}

async function signPayload(
  privateKey: CryptoKey,
  payload: SignedLicensePayload,
): Promise<SignedLicenseEnvelope> {
  const payloadJson = JSON.stringify(payload);
  const sig = await crypto.subtle.sign(
    { name: 'Ed25519' },
    privateKey,
    new TextEncoder().encode(payloadJson),
  );
  return {
    payloadJson,
    signatureBase64: bytesToBase64(sig),
  };
}

describe('WebCryptoEd25519LicenseVerifier', () => {
  it('verifies a valid active Ed25519 license offline', async () => {
    const { privateKey, pinnedPublicKey } = await createTestEd25519KeyPair();
    const verifier = new WebCryptoEd25519LicenseVerifier(pinnedPublicKey);

    const payload: SignedLicensePayload = {
      licenseId: '11111111-1111-4111-8111-111111111111',
      accountId: '22222222-2222-4222-8222-222222222222',
      tier: 'PRO',
      entitlements: {
        maxBanks: null,
        maxMobileDevices: 3,
        advancedReports: true,
        businessFeatures: false,
      },
      issuedAt: '2026-01-01T00:00:00.000Z',
      expiresAt: '2027-01-01T00:00:00.000Z',
      signatureAlgorithm: 'Ed25519',
      keyId: pinnedPublicKey.keyId,
    };

    const envelope = await signPayload(privateKey, payload);
    const result = await verifier.verify(envelope, '2026-06-01T00:00:00.000Z');

    expect(result.valid).toBe(true);
    expect(result.status).toBe('ACTIVE');
    expect(result.payload?.tier).toBe('PRO');
  });

  it('preserves read access when a validly signed license expires', async () => {
    const { privateKey, pinnedPublicKey } = await createTestEd25519KeyPair();
    const verifier = new WebCryptoEd25519LicenseVerifier(pinnedPublicKey);

    const payload: SignedLicensePayload = {
      licenseId: '33333333-3333-4333-8333-333333333333',
      accountId: '22222222-2222-4222-8222-222222222222',
      tier: 'BUSINESS',
      entitlements: {
        maxBanks: null,
        maxMobileDevices: 10,
        advancedReports: true,
        businessFeatures: true,
      },
      issuedAt: '2025-01-01T00:00:00.000Z',
      expiresAt: '2026-01-01T00:00:00.000Z',
      signatureAlgorithm: 'Ed25519',
      keyId: pinnedPublicKey.keyId,
    };

    const envelope = await signPayload(privateKey, payload);
    const result = await verifier.verify(envelope, '2026-06-01T00:00:00.000Z');

    expect(result.valid).toBe(true);
    expect(result.status).toBe('EXPIRED_READ_ACCESS_PRESERVED');
    expect(result.payload?.licenseId).toBe(payload.licenseId);
  });

  it('rejects tampered payload and mismatched keyId', async () => {
    const { privateKey, pinnedPublicKey } = await createTestEd25519KeyPair();
    const verifier = new WebCryptoEd25519LicenseVerifier(pinnedPublicKey);

    const payload: SignedLicensePayload = {
      licenseId: '44444444-4444-4444-8444-444444444444',
      accountId: '22222222-2222-4222-8222-222222222222',
      tier: 'FREE',
      entitlements: {
        maxBanks: 1,
        maxMobileDevices: 1,
        advancedReports: false,
        businessFeatures: false,
      },
      issuedAt: '2026-01-01T00:00:00.000Z',
      expiresAt: '2027-01-01T00:00:00.000Z',
      signatureAlgorithm: 'Ed25519',
      keyId: pinnedPublicKey.keyId,
    };

    const envelope = await signPayload(privateKey, payload);
    const tampered: SignedLicenseEnvelope = {
      payloadJson: envelope.payloadJson.replace('"FREE"', '"PRO"'),
      signatureBase64: envelope.signatureBase64,
    };

    expect((await verifier.verify(tampered, '2026-06-01T00:00:00.000Z')).valid).toBe(false);
    expect((await verifier.verify(tampered, '2026-06-01T00:00:00.000Z')).status).toBe(
      'INVALID_SIGNATURE',
    );

    const otherKey = await createTestEd25519KeyPair();
    const wrongVerifier = new WebCryptoEd25519LicenseVerifier({
      ...otherKey.pinnedPublicKey,
      keyId: 'other-key-id',
    });
    expect((await wrongVerifier.verify(envelope, '2026-06-01T00:00:00.000Z')).status).toBe(
      'INVALID_SIGNATURE',
    );
  });

  it('returns UNCONFIGURED when no pinned public key is available', async () => {
    const verifier = new WebCryptoEd25519LicenseVerifier(null);
    const res = await verifier.verify(
      { payloadJson: '{}', signatureBase64: 'A'.repeat(88) },
      '2026-06-01T00:00:00.000Z',
    );
    expect(res.valid).toBe(false);
    expect(res.status).toBe('UNCONFIGURED');
  });
});
