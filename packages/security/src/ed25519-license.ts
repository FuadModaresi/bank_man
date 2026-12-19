import type {
  LicenseVerificationResult,
  PinnedLicensePublicKey,
  SignedLicenseEnvelope,
  SignedLicensePayload,
} from '@bank-manager/types';
import { signedLicenseEnvelopeSchema, signedLicensePayloadSchema } from '@bank-manager/validation';
import type { LicenseVerifier } from './crypto-contracts';

function decodeBase64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    view[i] = binary.charCodeAt(i);
  }
  return view;
}

/**
 * Offline Ed25519 license verifier using the standard Web Crypto API.
 * Uses ONLY the pinned SPKI public key — private signing keys NEVER leave the server.
 *
 * Non-negotiable product rule:
 *   An expired license with a valid signature returns `EXPIRED_READ_ACCESS_PRESERVED`
 *   so local financial data is NEVER deleted or locked.
 */
export class WebCryptoEd25519LicenseVerifier implements LicenseVerifier {
  private readonly pinnedKey: PinnedLicensePublicKey | null;
  private cachedCryptoKey: CryptoKey | null = null;

  constructor(pinnedKey: PinnedLicensePublicKey | null) {
    this.pinnedKey = pinnedKey;
  }

  private async getPublicKey(): Promise<CryptoKey> {
    if (this.pinnedKey === null) {
      throw new Error('No pinned Ed25519 public key configured.');
    }
    if (this.cachedCryptoKey !== null) {
      return this.cachedCryptoKey;
    }

    const spkiBytes = decodeBase64ToBytes(this.pinnedKey.publicKeySpkiBase64);
    const key = await crypto.subtle.importKey(
      'spki',
      spkiBytes,
      { name: 'Ed25519' },
      false,
      ['verify'],
    );
    this.cachedCryptoKey = key;
    return key;
  }

  async verify(
    envelope: SignedLicenseEnvelope,
    nowIso: string = new Date().toISOString(),
  ): Promise<LicenseVerificationResult> {
    if (this.pinnedKey === null) {
      return {
        valid: false,
        status: 'UNCONFIGURED',
        reason: 'کلید عمومی امضای لایسنس هنوز تنظیم نشده است.',
      };
    }

    const parsedEnvelope = signedLicenseEnvelopeSchema.safeParse(envelope);
    if (!parsedEnvelope.success) {
      return {
        valid: false,
        status: 'INVALID_SIGNATURE',
        reason: 'ساختار پاکت لایسنس نامعتبر است.',
      };
    }

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(parsedEnvelope.data.payloadJson);
    } catch {
      return {
        valid: false,
        status: 'INVALID_SIGNATURE',
        reason: 'محتوای JSON لایسنس قابل خواندن نیست.',
      };
    }

    const parsedPayload = signedLicensePayloadSchema.safeParse(rawJson);
    if (!parsedPayload.success) {
      return {
        valid: false,
        status: 'INVALID_SIGNATURE',
        reason: 'فیلدهای داخلی لایسنس نامعتبر هستند.',
      };
    }

    const payload: SignedLicensePayload = parsedPayload.data;

    if (payload.keyId !== this.pinnedKey.keyId) {
      return {
        valid: false,
        status: 'INVALID_SIGNATURE',
        reason: 'شناسه کلید امضا با کلید عمومی تثبیت‌شده مطابقت ندارد.',
      };
    }

    let signatureBytes: Uint8Array<ArrayBuffer>;
    try {
      signatureBytes = decodeBase64ToBytes(parsedEnvelope.data.signatureBase64);
    } catch {
      return {
        valid: false,
        status: 'INVALID_SIGNATURE',
        reason: 'فرمت Base64 امضای دیجیتال نامعتبر است.',
      };
    }

    if (signatureBytes.byteLength !== 64) {
      return {
        valid: false,
        status: 'INVALID_SIGNATURE',
        reason: 'طول امضای Ed25519 باید دقیقاً ۶۴ بایت باشد.',
      };
    }

    let isSignatureValid = false;
    try {
      const publicKey = await this.getPublicKey();
      const messageBytes = new TextEncoder().encode(parsedEnvelope.data.payloadJson);
      isSignatureValid = await crypto.subtle.verify(
        { name: 'Ed25519' },
        publicKey,
        signatureBytes,
        messageBytes,
      );
    } catch {
      return {
        valid: false,
        status: 'INVALID_SIGNATURE',
        reason: 'بررسی رمزنگاری امضای Ed25519 با خطا مواجه شد.',
      };
    }

    if (!isSignatureValid) {
      return {
        valid: false,
        status: 'INVALID_SIGNATURE',
        reason: 'امضای دیجیتال نامعتبر است یا فایل لایسنس دست‌کاری شده است.',
      };
    }

    const nowMs = Date.parse(nowIso);
    const expiresMs = Date.parse(payload.expiresAt);
    const issuedMs = Date.parse(payload.issuedAt);
    if (Number.isNaN(nowMs) || Number.isNaN(expiresMs) || Number.isNaN(issuedMs)) {
      return {
        valid: false,
        status: 'INVALID_SIGNATURE',
        reason: 'برچسب زمانی لایسنس نامعتبر است.',
      };
    }

    if (nowMs > expiresMs) {
      return {
        valid: true,
        status: 'EXPIRED_READ_ACCESS_PRESERVED',
        payload,
        reason: 'اعتبار زمانی لایسنس به پایان رسیده، اما دسترسی خواندن و پشتیبان‌گیری داده‌های محلی حفظ شده است.',
      };
    }

    return {
      valid: true,
      status: 'ACTIVE',
      payload,
    };
  }
}
