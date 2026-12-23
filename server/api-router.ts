import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { TIER_ENTITLEMENTS } from '../packages/core/src/license.ts';
import type { SignedLicensePayload, SubscriptionTier } from '../packages/types/src/index.ts';
import {
  issueLicenseRequestSchema,
  loginRequestSchema,
  registerDeviceRequestSchema,
  registerUserRequestSchema,
  requestPhoneOtpRequestSchema,
  verifyPhoneOtpRequestSchema,
} from '../packages/validation/src/schemas.ts';
import {
  findForbiddenFinancialField,
  MinimalAuthLicenseStore,
  toPublicUserProfile,
} from './auth-store.ts';
import {
  Ed25519LicenseSigner,
  hashPassword,
  SessionTokenService,
  verifyPassword,
} from './crypto.ts';
import {
  createSmsGatewayFromEnv,
  maskPhoneNumber,
  OtpService,
  type SmsGateway,
} from './sms-gateway/index.ts';

interface AuthenticatedRequest extends Request {
  auth?: {
    readonly accountId: string;
    readonly email: string;
  };
}

interface RateBucket {
  count: number;
  resetAt: number;
}

export interface ApiRouterDependencies {
  readonly store?: MinimalAuthLicenseStore;
  readonly sessions?: SessionTokenService;
  readonly signer?: Ed25519LicenseSigner;
  /** Optional override for tests; defaults to `createSmsGatewayFromEnv()`. */
  readonly smsGateway?: SmsGateway;
  /** Optional override for tests; defaults to an `OtpService` backed by `smsGateway`. */
  readonly otpService?: OtpService;
  /** Optional clock override for deterministic OTP expiry tests. */
  readonly now?: (() => number) | undefined;
}

export function createApiRouter(deps: ApiRouterDependencies = {}) {
  const store = deps.store ?? new MinimalAuthLicenseStore();
  const sessions = deps.sessions ?? new SessionTokenService();
  const signer = deps.signer ?? new Ed25519LicenseSigner();
  const smsGateway = deps.smsGateway ?? createSmsGatewayFromEnv();
  const otpService =
    deps.otpService ??
    new OtpService({
      gateway: smsGateway,
      ...(deps.now !== undefined ? { now: deps.now } : {}),
    });
  const router = express.Router();

  // Security headers + strict no-cache on identity/license API responses
  router.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    next();
  });

  // Strict small body cap — financial data payloads are never accepted
  router.use(express.json({ limit: '32kb' }));

  // Defense-in-depth rejection of any financial field names sent to the server
  router.use((req: Request, res: Response, next: NextFunction) => {
    if (req.body !== undefined && req.body !== null) {
      const forbidden = findForbiddenFinancialField(req.body);
      if (forbidden !== null) {
        res.status(400).json({
          error: 'FINANCIAL_DATA_REJECTED',
          message: `ارسال داده‌های مالی به سرور مجاز نیست (فیلد غیرمجاز: ${forbidden}).`,
        });
        return;
      }
    }
    next();
  });

  // Precomputed dummy password hash for constant-work login checks on unknown emails.
  const dummyPasswordHashPromise = hashPassword(crypto.randomBytes(24).toString('base64'));

  // Bounded sliding-window rate limit for credential endpoints (prunes expired entries to prevent memory growth).
  const rateBuckets = new Map<string, RateBucket>();
  const MAX_RATE_BUCKETS = 2000;
  const authRateLimit = (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip ?? 'unknown';
    const now = Date.now();
    if (rateBuckets.size > MAX_RATE_BUCKETS) {
      for (const [bucketKey, bucket] of rateBuckets.entries()) {
        if (now > bucket.resetAt) {
          rateBuckets.delete(bucketKey);
        }
      }
      if (rateBuckets.size > MAX_RATE_BUCKETS) {
        const oldestKey = rateBuckets.keys().next().value;
        if (oldestKey !== undefined) {
          rateBuckets.delete(oldestKey);
        }
      }
    }
    const existing = rateBuckets.get(key);
    if (existing === undefined || now > existing.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    if (existing.count >= 20) {
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: 'تعداد درخواست‌ها زیاد است. لطفاً یک دقیقه دیگر تلاش کنید.',
      });
      return;
    }
    existing.count += 1;
    next();
  };

  const requireAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (authHeader === undefined || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'UNAUTHORIZED',
        message: 'برای دسترسی به این بخش ابتدا وارد حساب کاربری شوید.',
      });
      return;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    const claims = sessions.verify(token);
    if (claims === null) {
      res.status(401).json({
        error: 'INVALID_SESSION',
        message: 'نشست کاربری نامعتبر یا منقضی شده است.',
      });
      return;
    }
    const user = store.findUserById(claims.sub);
    if (user === null) {
      res.status(401).json({
        error: 'INVALID_SESSION',
        message: 'حساب کاربری مرتبط یافت نشد.',
      });
      return;
    }
    req.auth = { accountId: user.id, email: user.email };
    next();
  };

  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'bank-manager-identity-license',
      storesFinancialData: false,
      signingAlgorithm: 'Ed25519',
      smsGateway: {
        provider: smsGateway.providerId,
        configured: smsGateway.configured,
      },
    });
  });

  // Safe-to-expose SMS gateway metadata (no secrets, no phone numbers).
  router.get('/sms-gateway/status', (_req: Request, res: Response) => {
    res.json(otpService.getPublicStatus());
  });

  // Exposes ONLY the public SPKI verification key — private signing key never leaves server
  router.get('/licenses/public-key', (_req: Request, res: Response) => {
    res.json({ publicKey: signer.getPublicKeyInfo() });
  });

  router.post('/auth/register', authRateLimit, async (req: Request, res: Response) => {
    const parsed = registerUserRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message ?? 'ورودی‌های ثبت‌نام نامعتبر هستند.',
      });
      return;
    }

    const { email, password, displayName, phoneNumber } = parsed.data;
    if (store.findUserByEmail(email) !== null) {
      res.status(409).json({
        error: 'EMAIL_EXISTS',
        message: 'این ایمیل قبلاً ثبت شده است.',
      });
      return;
    }

    const passwordHash = await hashPassword(password);
    const nowIso = new Date().toISOString();
    const userId = crypto.randomUUID();
    const newUser = {
      id: userId,
      email,
      ...(displayName !== undefined ? { displayName } : {}),
      ...(phoneNumber !== undefined ? { phoneNumber } : {}),
      emailVerified: false,
      phoneVerified: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      passwordHash,
    };

    store.createUser(newUser);

    // Automatically issue an initial signed FREE license on account creation
    const freeExpiresIso = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    const licenseId = crypto.randomUUID();
    const freeEnvelope = signer.signPayload({
      licenseId,
      accountId: userId,
      tier: 'FREE',
      entitlements: TIER_ENTITLEMENTS.FREE,
      issuedAt: nowIso,
      expiresAt: freeExpiresIso,
    });
    const freePayload = JSON.parse(freeEnvelope.payloadJson) as SignedLicensePayload;
    store.saveLicense({
      licenseId,
      accountId: userId,
      payload: freePayload,
      envelope: freeEnvelope,
      createdAt: nowIso,
    });

    const session = sessions.issue(userId, email);
    res.status(201).json({
      accessToken: session.accessToken,
      expiresAt: session.expiresAt,
      user: toPublicUserProfile(newUser),
      licenseEnvelope: freeEnvelope,
      publicKey: signer.getPublicKeyInfo(),
    });
  });

  router.post('/auth/login', authRateLimit, async (req: Request, res: Response) => {
    const parsed = loginRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message ?? 'ایمیل یا رمز عبور نامعتبر است.',
      });
      return;
    }

    const user = store.findUserByEmail(parsed.data.email);
    if (user === null) {
      // Run dummy scrypt verification so unknown-email rejections take similar time as wrong-password rejections.
      await verifyPassword(parsed.data.password, await dummyPasswordHashPromise);
      res.status(401).json({
        error: 'INVALID_CREDENTIALS',
        message: 'ایمیل یا رمز عبور نادرست است.',
      });
      return;
    }

    const ok = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!ok) {
      res.status(401).json({
        error: 'INVALID_CREDENTIALS',
        message: 'ایمیل یا رمز عبور نادرست است.',
      });
      return;
    }

    const session = sessions.issue(user.id, user.email);
    const latestLicense = store.getLatestLicenseForAccount(user.id);
    res.json({
      accessToken: session.accessToken,
      expiresAt: session.expiresAt,
      user: toPublicUserProfile(user),
      ...(latestLicense !== null ? { licenseEnvelope: latestLicense.envelope } : {}),
      publicKey: signer.getPublicKeyInfo(),
    });
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = store.findUserById(req.auth!.accountId);
    if (user === null) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'کاربر یافت نشد.' });
      return;
    }
    res.json({ user: toPublicUserProfile(user) });
  });

  router.post('/auth/logout', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // Phone verification via SMS gateway (OTP). Identity metadata only — no
  // financial fields are accepted here (global forbidden-field guard applies).
  // -------------------------------------------------------------------------

  router.post(
    '/auth/phone/request-otp',
    authRateLimit,
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = requestPhoneOtpRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'شماره موبایل نامعتبر است.',
        });
        return;
      }

      const user = store.findUserById(req.auth!.accountId);
      if (user === null) {
        res.status(404).json({ error: 'NOT_FOUND', message: 'کاربر یافت نشد.' });
        return;
      }

      const candidatePhone = parsed.data.phoneNumber ?? user.phoneNumber;
      if (candidatePhone === undefined) {
        res.status(400).json({
          error: 'PHONE_NUMBER_REQUIRED',
          message: 'برای دریافت کد تأیید، شماره موبایل را وارد کنید.',
        });
        return;
      }

      const result = await otpService.requestOtp({
        accountId: user.id,
        phoneNumber: candidatePhone,
      });

      if (!result.ok) {
        if (result.retryAfterSeconds !== undefined) {
          res.setHeader('Retry-After', String(result.retryAfterSeconds));
        }
        res.status(result.status).json({
          error: result.errorCode,
          message: result.message,
          ...(result.retryAfterSeconds !== undefined
            ? { retryAfterSeconds: result.retryAfterSeconds }
            : {}),
        });
        return;
      }

      res.json({
        ok: true,
        maskedPhone: maskPhoneNumber(result.phoneNumber),
        expiresAt: result.expiresAt,
        resendAfterSeconds: result.resendAfterSeconds,
        provider: result.provider,
        ...(result.devCode !== undefined ? { devCode: result.devCode } : {}),
      });
    },
  );

  router.post(
    '/auth/phone/verify-otp',
    authRateLimit,
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const parsed = verifyPhoneOtpRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          error: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'کد تأیید باید ۶ رقم باشد.',
        });
        return;
      }

      const result = otpService.verifyOtp({
        accountId: req.auth!.accountId,
        code: parsed.data.code,
      });

      if (!result.ok) {
        res.status(result.status).json({
          error: result.errorCode,
          message: result.message,
          ...(result.remainingAttempts !== undefined
            ? { remainingAttempts: result.remainingAttempts }
            : {}),
        });
        return;
      }

      const updatedUser = store.updateUserPhoneVerification(
        req.auth!.accountId,
        result.phoneNumber,
        new Date().toISOString(),
      );
      if (updatedUser === null) {
        res.status(404).json({ error: 'NOT_FOUND', message: 'کاربر یافت نشد.' });
        return;
      }

      res.json({ ok: true, user: updatedUser });
    },
  );

  router.get('/devices', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const devices = store.listAllDevicesByAccount(req.auth!.accountId);
    res.json({ devices });
  });

  router.post('/devices', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const parsed = registerDeviceRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message ?? 'اطلاعات دستگاه نامعتبر است.',
      });
      return;
    }

    const accountId = req.auth!.accountId;
    const latestLicense = store.getLatestLicenseForAccount(accountId);
    const isLicenseActive =
      latestLicense !== null && Date.now() <= Date.parse(latestLicense.payload.expiresAt);
    const maxMobileDevices = isLicenseActive
      ? latestLicense.payload.entitlements.maxMobileDevices
      : TIER_ENTITLEMENTS.FREE.maxMobileDevices;

    const existingActive = store.listActiveDevicesByAccount(accountId);
    const match = existingActive.find(
      (d) => d.deviceFingerprint === parsed.data.deviceFingerprint,
    );

    const nowIso = new Date().toISOString();
    if (match !== undefined) {
      const updated = {
        ...match,
        deviceLabel: parsed.data.deviceLabel,
        lastSeenAt: nowIso,
      };
      store.saveDevice(updated);
      res.json({ device: updated });
      return;
    }

    if (parsed.data.platform === 'ANDROID') {
      const activeAndroidCount = existingActive.filter((d) => d.platform === 'ANDROID').length;
      if (activeAndroidCount >= maxMobileDevices) {
        res.status(403).json({
          error: 'DEVICE_LIMIT_REACHED',
          message: `حداکثر تعداد دستگاه موبایل مجاز (${maxMobileDevices}) ثبت شده است.`,
        });
        return;
      }
    }

    const created = {
      id: crypto.randomUUID(),
      accountId,
      deviceLabel: parsed.data.deviceLabel,
      platform: parsed.data.platform,
      deviceFingerprint: parsed.data.deviceFingerprint,
      lastSeenAt: nowIso,
      createdAt: nowIso,
    };
    store.saveDevice(created);
    res.status(201).json({ device: created });
  });

  router.delete('/devices/:deviceId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const deviceId = req.params['deviceId'];
    if (typeof deviceId !== 'string' || deviceId.length === 0) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'شناسه دستگاه نامعتبر است.' });
      return;
    }
    const found = store.findDeviceById(deviceId);
    if (found === null || found.accountId !== req.auth!.accountId) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'دستگاه مورد نظر یافت نشد.' });
      return;
    }
    const revoked = { ...found, revokedAt: new Date().toISOString() };
    store.saveDevice(revoked);
    res.json({ device: revoked });
  });

  router.get('/licenses/current', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const latest = store.getLatestLicenseForAccount(req.auth!.accountId);
    res.json({
      licenseEnvelope: latest?.envelope ?? null,
      publicKey: signer.getPublicKeyInfo(),
    });
  });

  router.post('/licenses/issue', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const parsed = issueLicenseRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message ?? 'درخواست صدور لایسنس نامعتبر است.',
      });
      return;
    }

    const tier: SubscriptionTier = parsed.data.tier;
    const isProduction = process.env['NODE_ENV'] === 'production';
    const allowDevIssuance = !isProduction && process.env['ALLOW_DEV_TIER_ISSUANCE'] !== 'false';

    if (tier !== 'FREE' && !allowDevIssuance) {
      res.status(402).json({
        error: 'ENTITLEMENT_REQUIRED',
        message: 'صدور لایسنس سطح Pro/Business نیازمند تأیید پرداخت یا فعال‌سازی مدیریتی است.',
      });
      return;
    }

    const durationDays = parsed.data.durationDays ?? (tier === 'FREE' ? 365 : 30);
    const nowMs = Date.now();
    const issuedAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + durationDays * 24 * 60 * 60 * 1000).toISOString();
    const licenseId = crypto.randomUUID();

    const envelope = signer.signPayload({
      licenseId,
      accountId: req.auth!.accountId,
      tier,
      entitlements: TIER_ENTITLEMENTS[tier],
      issuedAt,
      expiresAt,
    });
    const payload = JSON.parse(envelope.payloadJson) as SignedLicensePayload;

    store.saveLicense({
      licenseId,
      accountId: req.auth!.accountId,
      payload,
      envelope,
      createdAt: issuedAt,
    });

    res.status(201).json({
      licenseEnvelope: envelope,
      publicKey: signer.getPublicKeyInfo(),
    });
  });

  // Clean JSON error handler preventing stack traces or raw parser errors from leaking.
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const isSyntaxErr =
      typeof err === 'object' &&
      err !== null &&
      'type' in err &&
      (err as { type?: unknown }).type === 'entity.parse.failed';
    if (isSyntaxErr) {
      res.status(400).json({
        error: 'INVALID_JSON',
        message: 'ساختار JSON درخواست نامعتبر است.',
      });
      return;
    }
    res.status(500).json({
      error: 'INTERNAL_ERROR',
      message: 'خطای داخلی سرور رخ داد.',
    });
  });

  return router;
}
