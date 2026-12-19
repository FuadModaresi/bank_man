import crypto from 'node:crypto';
import type { PinnedLicensePublicKey, SignedLicenseEnvelope, SignedLicensePayload } from '../packages/types/src/index.ts';

const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 } as const;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface PasswordHashRecord {
  readonly passwordSaltBase64: string;
  readonly passwordHashBase64: string;
}

export function hashPassword(password: string): Promise<PasswordHashRecord> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16);
    crypto.scrypt(password, salt, SCRYPT_KEY_LENGTH, SCRYPT_PARAMS, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve({
        passwordSaltBase64: salt.toString('base64'),
        passwordHashBase64: derivedKey.toString('base64'),
      });
    });
  });
}

export function verifyPassword(password: string, record: PasswordHashRecord): Promise<boolean> {
  return new Promise((resolve, reject) => {
    let salt: Buffer;
    let expectedHash: Buffer;
    try {
      salt = Buffer.from(record.passwordSaltBase64, 'base64');
      expectedHash = Buffer.from(record.passwordHashBase64, 'base64');
    } catch {
      resolve(false);
      return;
    }

    crypto.scrypt(password, salt, SCRYPT_KEY_LENGTH, SCRYPT_PARAMS, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      if (derivedKey.byteLength !== expectedHash.byteLength) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(derivedKey, expectedHash));
    });
  });
}

export interface SessionClaims {
  readonly sub: string;
  readonly email: string;
  readonly iat: number;
  readonly exp: number;
}

/**
 * Stateless HMAC-SHA256 bearer session token signer/verifier.
 * Reads secret from `process.env.SESSION_SECRET` with an in-memory CSPRNG fallback
 * so no signing secret is ever hardcoded or written to disk.
 */
export class SessionTokenService {
  private readonly secret: Buffer;

  constructor(secretOverride?: string) {
    const configured = secretOverride ?? process.env['SESSION_SECRET'];
    if (configured !== undefined && configured.trim().length >= 32) {
      this.secret = Buffer.from(configured.trim(), 'utf8');
    } else {
      this.secret = crypto.randomBytes(32);
    }
  }

  issue(accountId: string, email: string, nowMs: number = Date.now()): {
    readonly accessToken: string;
    readonly expiresAt: string;
  } {
    const claims: SessionClaims = {
      sub: accountId,
      email,
      iat: nowMs,
      exp: nowMs + SESSION_TTL_MS,
    };
    const encodedClaims = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
    const signature = crypto
      .createHmac('sha256', this.secret)
      .update(encodedClaims)
      .digest('base64url');
    return {
      accessToken: `${encodedClaims}.${signature}`,
      expiresAt: new Date(claims.exp).toISOString(),
    };
  }

  verify(token: string, nowMs: number = Date.now()): SessionClaims | null {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const encodedClaims = parts[0];
    const providedSig = parts[1];
    if (encodedClaims === undefined || providedSig === undefined) return null;
    if (encodedClaims.length === 0 || providedSig.length === 0) return null;

    const expectedSig = crypto
      .createHmac('sha256', this.secret)
      .update(encodedClaims)
      .digest('base64url');

    const providedBuf = Buffer.from(providedSig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (providedBuf.byteLength !== expectedBuf.byteLength) return null;
    if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

    try {
      const parsed = JSON.parse(Buffer.from(encodedClaims, 'base64url').toString('utf8')) as unknown;
      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        typeof (parsed as SessionClaims).sub !== 'string' ||
        typeof (parsed as SessionClaims).email !== 'string' ||
        typeof (parsed as SessionClaims).exp !== 'number' ||
        typeof (parsed as SessionClaims).iat !== 'number'
      ) {
        return null;
      }
      const claims = parsed as SessionClaims;
      if (nowMs > claims.exp) return null;
      return claims;
    } catch {
      return null;
    }
  }
}

/**
 * Server-side Ed25519 license signer.
 * Private key NEVER leaves server memory and is NEVER returned by any API endpoint.
 */
export class Ed25519LicenseSigner {
  private readonly privateKey: crypto.KeyObject;
  private readonly publicInfo: PinnedLicensePublicKey;

  constructor(options?: { readonly privateKeyPem?: string; readonly keyId?: string }) {
    const configuredPem = options?.privateKeyPem ?? process.env['LICENSE_ED25519_PRIVATE_KEY_PEM'];
    const configuredKeyId = options?.keyId ?? process.env['LICENSE_KEY_ID'];

    if (configuredPem !== undefined && configuredPem.trim().length > 0) {
      const normalizedPem = configuredPem.replace(/\\n/g, '\n');
      const privateKey = crypto.createPrivateKey(normalizedPem);
      if (privateKey.asymmetricKeyType !== 'ed25519') {
        throw new Error('LICENSE_ED25519_PRIVATE_KEY_PEM must be an Ed25519 private key.');
      }
      const publicKey = crypto.createPublicKey(privateKey);
      const spkiDer = publicKey.export({ format: 'der', type: 'spki' });

      this.privateKey = privateKey;
      this.publicInfo = {
        keyId: configuredKeyId && configuredKeyId.trim().length >= 3 ? configuredKeyId.trim() : 'bm-ed25519-prod-1',
        algorithm: 'Ed25519',
        publicKeySpkiBase64: spkiDer.toString('base64'),
        ephemeralDevKey: false,
      };
    } else {
      const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
      const spkiDer = publicKey.export({ format: 'der', type: 'spki' });

      this.privateKey = privateKey;
      this.publicInfo = {
        keyId: configuredKeyId && configuredKeyId.trim().length >= 3 ? configuredKeyId.trim() : 'bm-ed25519-dev-ephemeral',
        algorithm: 'Ed25519',
        publicKeySpkiBase64: spkiDer.toString('base64'),
        ephemeralDevKey: true,
      };
    }
  }

  getPublicKeyInfo(): PinnedLicensePublicKey {
    return this.publicInfo;
  }

  signPayload(payload: Omit<SignedLicensePayload, 'signatureAlgorithm' | 'keyId'>): SignedLicenseEnvelope {
    const fullPayload: SignedLicensePayload = {
      ...payload,
      signatureAlgorithm: 'Ed25519',
      keyId: this.publicInfo.keyId,
    };
    const payloadJson = JSON.stringify(fullPayload);
    const signature = crypto.sign(null, Buffer.from(payloadJson, 'utf8'), this.privateKey);
    return {
      payloadJson,
      signatureBase64: signature.toString('base64'),
    };
  }
}
