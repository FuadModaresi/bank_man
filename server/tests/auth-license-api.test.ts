import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { evaluateLicenseAccess } from '@bank-manager/core';
import { WebCryptoEd25519LicenseVerifier } from '@bank-manager/security';
import type { PinnedLicensePublicKey, SignedLicenseEnvelope } from '@bank-manager/types';
import { createApiRouter } from '../api-router.ts';
import { MinimalAuthLicenseStore } from '../auth-store.ts';
import { Ed25519LicenseSigner, SessionTokenService } from '../crypto.ts';

describe('Phase 8 minimal auth, device registration & Ed25519 license API', () => {
  let baseUrl = '';
  let closeServer: () => Promise<void>;
  let signer: Ed25519LicenseSigner;

  beforeAll(async () => {
    const store = new MinimalAuthLicenseStore(':memory:');
    const sessions = new SessionTokenService();
    signer = new Ed25519LicenseSigner({ keyId: 'bm-ed25519-test-1' });

    const app = express();
    app.use('/api', createApiRouter({ store, sessions, signer }));

    await new Promise<void>((resolve) => {
      const server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        closeServer = () =>
          new Promise<void>((res, rej) => server.close((err) => (err ? rej(err) : res())));
        resolve();
      });
    });
  });

  afterAll(async () => {
    await closeServer();
  });

  it('registers user, issues signed FREE license, and verifies it strictly offline', async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'alice@example.com',
        password: 'StrongPassword#2026',
        displayName: 'Alice',
      }),
    });

    expect(regRes.status).toBe(201);
    const data = (await regRes.json()) as {
      accessToken: string;
      user: { id: string; email: string };
      licenseEnvelope: SignedLicenseEnvelope;
      publicKey: PinnedLicensePublicKey;
    };

    expect(data.accessToken.length).toBeGreaterThan(20);
    expect(data.publicKey.algorithm).toBe('Ed25519');

    // Offline verification using ONLY the pinned public key
    const verifier = new WebCryptoEd25519LicenseVerifier(data.publicKey);
    const verification = await verifier.verify(data.licenseEnvelope);
    expect(verification.valid).toBe(true);
    expect(verification.status).toBe('ACTIVE');

    const evalResult = evaluateLicenseAccess(verification);
    expect(evalResult.effectiveTier).toBe('FREE');
    expect(evalResult.canReadLocalData).toBe(true);
    expect(evalResult.canExportBackup).toBe(true);

    // Reject duplicate email
    const dupRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'alice@example.com',
        password: 'AnotherPassword#2026',
      }),
    });
    expect(dupRes.status).toBe(409);

    // Verify /auth/me requires bearer token
    const unauthMe = await fetch(`${baseUrl}/api/auth/me`);
    expect(unauthMe.status).toBe(401);

    const authMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${data.accessToken}` },
    });
    expect(authMe.status).toBe(200);
  });

  it('rejects any request containing financial field names', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'alice@example.com',
        password: 'StrongPassword#2026',
        rawSms: 'برداشت 100000 ریال',
      }),
    });
    expect(res.status).toBe(400);
    const json = (await res.json()) as { error: string };
    expect(json.error).toBe('FINANCIAL_DATA_REJECTED');
  });

  it('enforces per-account device ownership on revocation and respects Android limit', async () => {
    const loginA = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'alice@example.com',
        password: 'StrongPassword#2026',
      }),
    });
    const tokenA = ((await loginA.json()) as { accessToken: string }).accessToken;

    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'bob@example.com',
        password: 'AnotherStrongPassword#2026',
      }),
    });
    const tokenB = ((await regB.json()) as { accessToken: string }).accessToken;

    // Alice registers 1st Android device (allowed on FREE tier)
    const dev1Res = await fetch(`${baseUrl}/api/devices`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        deviceLabel: 'Alice Phone 1',
        platform: 'ANDROID',
        deviceFingerprint: 'fingerprint-alice-phone-0001',
      }),
    });
    expect(dev1Res.status).toBe(201);
    const dev1Id = ((await dev1Res.json()) as { device: { id: string } }).device.id;

    // 2nd Android device blocked on FREE tier
    const dev2Res = await fetch(`${baseUrl}/api/devices`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        deviceLabel: 'Alice Phone 2',
        platform: 'ANDROID',
        deviceFingerprint: 'fingerprint-alice-phone-0002',
      }),
    });
    expect(dev2Res.status).toBe(403);

    // Bob CANNOT revoke Alice's device
    const crossRevoke = await fetch(`${baseUrl}/api/devices/${dev1Id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(crossRevoke.status).toBe(404);

    // Alice CAN revoke her own device
    const selfRevoke = await fetch(`${baseUrl}/api/devices/${dev1Id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(selfRevoke.status).toBe(200);
  });

  it('preserves local read access when checking an expired Ed25519 license', async () => {
    const expiredEnvelope = signer.signPayload({
      licenseId: '99999999-9999-4999-8999-999999999999',
      accountId: '88888888-8888-4888-8888-888888888888',
      tier: 'PRO',
      entitlements: {
        maxBanks: null,
        maxMobileDevices: 3,
        advancedReports: true,
        businessFeatures: false,
      },
      issuedAt: '2024-01-01T00:00:00.000Z',
      expiresAt: '2025-01-01T00:00:00.000Z',
    });

    const verifier = new WebCryptoEd25519LicenseVerifier(signer.getPublicKeyInfo());
    const result = await verifier.verify(expiredEnvelope, '2026-12-18T12:00:00.000Z');
    const evaluation = evaluateLicenseAccess(result);

    expect(evaluation.status).toBe('EXPIRED_READ_ACCESS_PRESERVED');
    expect(evaluation.effectiveTier).toBe('FREE');
    expect(evaluation.canReadLocalData).toBe(true);
    expect(evaluation.canExportBackup).toBe(true);
  });
});
