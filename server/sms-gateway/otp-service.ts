import crypto from 'node:crypto';
import { normalizePhoneNumber } from './phone.ts';
import type {
  SmsGateway,
  SmsGatewayProviderId,
  SmsGatewayPublicStatus,
  SmsGatewaySendResult,
  SmsGatewayPurpose,
} from './types.ts';

const DEFAULT_TTL_SECONDS = 120;
const DEFAULT_RESEND_COOLDOWN_SECONDS = 60;
const DEFAULT_MAX_VERIFY_ATTEMPTS = 5;
const DEFAULT_MAX_PENDING_RECORDS = 5_000;

export type OtpRequestErrorCode =
  | 'INVALID_PHONE_NUMBER'
  | 'OTP_COOLDOWN'
  | 'SMS_GATEWAY_NOT_CONFIGURED'
  | 'SMS_GATEWAY_UNAVAILABLE';

export type OtpRequestResult =
  | {
      readonly ok: true;
      readonly phoneNumber: string;
      readonly expiresAt: string;
      readonly resendAfterSeconds: number;
      readonly provider: SmsGatewayProviderId;
      /** Present ONLY for the non-production console provider. */
      readonly devCode?: string;
    }
  | {
      readonly ok: false;
      readonly status: number;
      readonly errorCode: OtpRequestErrorCode;
      readonly message: string;
      readonly retryAfterSeconds?: number;
    };

export type OtpVerifyErrorCode =
  | 'OTP_NOT_FOUND'
  | 'OTP_EXPIRED'
  | 'OTP_INVALID'
  | 'OTP_TOO_MANY_ATTEMPTS';

export type OtpVerifyResult =
  | { readonly ok: true; readonly phoneNumber: string }
  | {
      readonly ok: false;
      readonly status: number;
      readonly errorCode: OtpVerifyErrorCode;
      readonly message: string;
      readonly remainingAttempts?: number;
    };

interface OtpRecord {
  readonly phoneNumber: string;
  readonly codeHash: Buffer;
  sentAtMs: number;
  expiresAtMs: number;
  failedAttempts: number;
  inFlight: boolean;
}

export interface OtpServiceOptions {
  readonly gateway: SmsGateway;
  readonly now?: (() => number) | undefined;
  readonly generateCode?: (() => string) | undefined;
  readonly hashSecret?: string | undefined;
  readonly ttlMs?: number | undefined;
  readonly resendCooldownMs?: number | undefined;
  readonly maxAttempts?: number | undefined;
  readonly maxPendingRecords?: number | undefined;
}

function readPositiveIntEnv(key: string, fallbackSeconds: number): number {
  const raw = process.env[key];
  if (raw === undefined || !/^\d+$/.test(raw.trim())) return fallbackSeconds;
  const parsed = Number(raw.trim());
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallbackSeconds;
}

/**
 * In-memory, single-use phone-verification OTP service.
 *
 * Security properties:
 *  - OTP codes are never stored in plaintext; only an HMAC-SHA256 digest keyed by
 *    a server-side secret is kept in memory (no disk persistence, no DB, no logs).
 *  - Codes expire after `ttlMs` and are invalidated after `maxAttempts` failures.
 *  - Resends are throttled per account to prevent SMS pumping / provider abuse.
 *  - No financial data is ever accepted or included in the SMS text.
 */
export class OtpService {
  private readonly gateway: SmsGateway;
  private readonly now: () => number;
  private readonly generateCode: () => string;
  private readonly hashSecret: Buffer;
  private readonly ttlMs: number;
  private readonly resendCooldownMs: number;
  private readonly maxAttempts: number;
  private readonly maxPendingRecords: number;
  private readonly records = new Map<string, OtpRecord>();

  constructor(options: OtpServiceOptions) {
    this.gateway = options.gateway;
    this.now = options.now ?? (() => Date.now());
    this.generateCode =
      options.generateCode ??
      (() => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0'));
    this.ttlMs =
      options.ttlMs ??
      readPositiveIntEnv('SMS_OTP_TTL_SECONDS', DEFAULT_TTL_SECONDS) * 1000;
    this.resendCooldownMs =
      options.resendCooldownMs ??
      readPositiveIntEnv('SMS_OTP_RESEND_COOLDOWN_SECONDS', DEFAULT_RESEND_COOLDOWN_SECONDS) *
        1000;
    this.maxAttempts =
      options.maxAttempts ??
      readPositiveIntEnv('SMS_OTP_MAX_ATTEMPTS', DEFAULT_MAX_VERIFY_ATTEMPTS);
    this.maxPendingRecords = options.maxPendingRecords ?? DEFAULT_MAX_PENDING_RECORDS;

    const configuredSecret =
      options.hashSecret ??
      process.env['SMS_OTP_HASH_SECRET'] ??
      process.env['SESSION_SECRET'];
    this.hashSecret =
      configuredSecret !== undefined && configuredSecret.trim().length > 0
        ? crypto.createHash('sha256').update(configuredSecret.trim(), 'utf8').digest()
        : crypto.randomBytes(32);
  }

  getPublicStatus(): SmsGatewayPublicStatus {
    return {
      provider: this.gateway.providerId,
      configured: this.gateway.configured,
      otpTtlSeconds: Math.round(this.ttlMs / 1000),
      resendCooldownSeconds: Math.round(this.resendCooldownMs / 1000),
      maxVerifyAttempts: this.maxAttempts,
      storesFinancialData: false,
    };
  }

  async requestOtp(input: {
    readonly accountId: string;
    readonly phoneNumber: string;
  }): Promise<OtpRequestResult> {
    const normalizedPhone = normalizePhoneNumber(input.phoneNumber);
    if (normalizedPhone === null) {
      return {
        ok: false,
        status: 400,
        errorCode: 'INVALID_PHONE_NUMBER',
        message: 'شماره موبایل معتبر نیست.',
      };
    }

    const nowMs = this.now();
    this.pruneExpired(nowMs);

    const existing = this.records.get(input.accountId);
    if (existing !== undefined && existing.inFlight) {
      return this.cooldownFailure(Math.ceil(this.resendCooldownMs / 1000));
    }
    if (existing !== undefined) {
      const elapsedMs = nowMs - existing.sentAtMs;
      if (elapsedMs < this.resendCooldownMs) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((this.resendCooldownMs - elapsedMs) / 1000),
        );
        return this.cooldownFailure(retryAfterSeconds);
      }
    }

    const code = this.generateCode();
    if (!/^\d{6}$/.test(code)) {
      throw new Error('OTP generator must return a 6-digit numeric code.');
    }

    const record: OtpRecord = {
      phoneNumber: normalizedPhone,
      codeHash: this.hashOtp(input.accountId, normalizedPhone, code),
      sentAtMs: nowMs,
      expiresAtMs: nowMs + this.ttlMs,
      failedAttempts: 0,
      inFlight: true,
    };
    this.enforceCapacity();
    this.records.set(input.accountId, record);

    const purpose: SmsGatewayPurpose = 'PHONE_VERIFICATION';
    const text =
      `کد تأیید شماره موبایل Bank Manager: ${code}\n` +
      'این کد را در اختیار دیگران قرار ندهید.';

    let sendResult: SmsGatewaySendResult;
    try {
      sendResult = await this.gateway.sendSms({
        to: normalizedPhone,
        text,
        otpCode: code,
        purpose,
      });
    } catch {
      sendResult = {
        ok: false,
        errorCode: 'GATEWAY_NETWORK_ERROR',
        errorMessage: 'SMS gateway call failed unexpectedly.',
      };
    }

    if (!sendResult.ok) {
      if (this.records.get(input.accountId) === record) {
        this.records.delete(input.accountId);
      }
      if (sendResult.errorCode === 'GATEWAY_NOT_CONFIGURED') {
        return {
          ok: false,
          status: 503,
          errorCode: 'SMS_GATEWAY_NOT_CONFIGURED',
          message: 'درگاه پیامک روی سرور فعال نیست؛ ارسال کد تأیید امکان‌پذیر نیست.',
        };
      }
      return {
        ok: false,
        status: 502,
        errorCode: 'SMS_GATEWAY_UNAVAILABLE',
        message: 'ارسال پیامک تأیید در حال حاضر ممکن نیست. لطفاً بعداً تلاش کنید.',
      };
    }

    const completedAtMs = this.now();
    record.inFlight = false;
    record.sentAtMs = completedAtMs;
    record.expiresAtMs = completedAtMs + this.ttlMs;

    return {
      ok: true,
      phoneNumber: normalizedPhone,
      expiresAt: new Date(record.expiresAtMs).toISOString(),
      resendAfterSeconds: Math.ceil(this.resendCooldownMs / 1000),
      provider: this.gateway.providerId,
      ...(this.gateway.exposeDevOtpCode ? { devCode: code } : {}),
    };
  }

  verifyOtp(input: { readonly accountId: string; readonly code: string }): OtpVerifyResult {
    const record = this.records.get(input.accountId);
    if (record === undefined || record.inFlight) {
      return {
        ok: false,
        status: 400,
        errorCode: 'OTP_NOT_FOUND',
        message: 'ابتدا کد تأیید را درخواست کنید.',
      };
    }

    const nowMs = this.now();
    if (nowMs > record.expiresAtMs) {
      this.records.delete(input.accountId);
      return {
        ok: false,
        status: 410,
        errorCode: 'OTP_EXPIRED',
        message: 'کد تأیید منقضی شده است؛ کد جدید درخواست کنید.',
      };
    }

    const candidate = this.hashOtp(input.accountId, record.phoneNumber, input.code);
    const matches =
      candidate.length === record.codeHash.length &&
      crypto.timingSafeEqual(candidate, record.codeHash);

    if (!matches) {
      record.failedAttempts += 1;
      const remainingAttempts = Math.max(0, this.maxAttempts - record.failedAttempts);
      if (remainingAttempts === 0) {
        this.records.delete(input.accountId);
        return {
          ok: false,
          status: 429,
          errorCode: 'OTP_TOO_MANY_ATTEMPTS',
          message: 'تعداد تلاش‌های ناموفق زیاد است؛ کد تأیید جدید درخواست کنید.',
        };
      }
      return {
        ok: false,
        status: 400,
        errorCode: 'OTP_INVALID',
        message: 'کد تأیید نادرست است.',
        remainingAttempts,
      };
    }

    const verifiedPhone = record.phoneNumber;
    this.records.delete(input.accountId);
    return { ok: true, phoneNumber: verifiedPhone };
  }

  private hashOtp(accountId: string, phoneNumber: string, code: string): Buffer {
    return crypto
      .createHmac('sha256', this.hashSecret)
      .update(`${accountId}|${phoneNumber}|${code}`, 'utf8')
      .digest();
  }

  private cooldownFailure(retryAfterSeconds: number): OtpRequestResult {
    return {
      ok: false,
      status: 429,
      errorCode: 'OTP_COOLDOWN',
      message: 'کد تأیید قبلاً ارسال شده است؛ لطفاً کمی صبر کنید و سپس دوباره تلاش کنید.',
      retryAfterSeconds,
    };
  }

  private pruneExpired(nowMs: number): void {
    for (const [accountId, record] of this.records) {
      if (!record.inFlight && nowMs > record.expiresAtMs) {
        this.records.delete(accountId);
      }
    }
  }

  private enforceCapacity(): void {
    if (this.records.size < this.maxPendingRecords) return;
    let oldestKey: string | null = null;
    let oldestSentAt = Number.POSITIVE_INFINITY;
    for (const [accountId, record] of this.records) {
      if (!record.inFlight && record.sentAtMs < oldestSentAt) {
        oldestKey = accountId;
        oldestSentAt = record.sentAtMs;
      }
    }
    if (oldestKey !== null) {
      this.records.delete(oldestKey);
    }
  }
}
