import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiRouter } from '../api-router.ts';
import { MinimalAuthLicenseStore } from '../auth-store.ts';
import { Ed25519LicenseSigner, SessionTokenService } from '../crypto.ts';
import {
  ConsoleSmsGateway,
  createSmsGatewayFromEnv,
  DisabledSmsGateway,
  KavenegarSmsGateway,
  maskPhoneNumber,
  MellipayamakSmsGateway,
  normalizePhoneNumber,
  OtpService,
  SmsIrGateway,
  TwilioSmsGateway,
  type FetchLike,
  type SmsGateway,
  type SmsGatewayProviderId,
  type SmsGatewaySendResult,
  type SmsOutboundMessage,
} from '../sms-gateway/index.ts';

class RecordingGateway implements SmsGateway {
  readonly providerId: SmsGatewayProviderId = 'console';
  readonly configured = true;
  readonly exposeDevOtpCode = true;
  readonly sent: SmsOutboundMessage[] = [];
  result: SmsGatewaySendResult = { ok: true, providerMessageId: 'rec-1' };

  async sendSms(message: SmsOutboundMessage): Promise<SmsGatewaySendResult> {
    this.sent.push(message);
    return this.result;
  }
}

interface FetchCall {
  readonly url: string;
  readonly init: RequestInit | undefined;
}

function createFetchMock(response: {
  readonly status?: number;
  readonly body?: unknown;
  readonly throws?: Error;
}): { readonly fetchImpl: FetchLike; readonly calls: FetchCall[] } {
  const calls: FetchCall[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    calls.push({ url, init });
    if (response.throws !== undefined) {
      throw response.throws;
    }
    const status = response.status ?? 200;
    return new Response(JSON.stringify(response.body ?? {}), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  return { fetchImpl, calls };
}

describe('SMS gateway phone normalization', () => {
  it('normalizes Iranian local and international phone numbers to E.164', () => {
    expect(normalizePhoneNumber('09121234567')).toBe('+989121234567');
    expect(normalizePhoneNumber('0912 123 4567')).toBe('+989121234567');
    expect(normalizePhoneNumber('۰۹۱۲۱۲۳۴۵۶۷')).toBe('+989121234567');
    expect(normalizePhoneNumber('9121234567')).toBe('+989121234567');
    expect(normalizePhoneNumber('+98 912 123 4567')).toBe('+989121234567');
    expect(normalizePhoneNumber('00989121234567')).toBe('+989121234567');
    expect(normalizePhoneNumber('+1 (415) 555-2671')).toBe('+14155552671');
    expect(normalizePhoneNumber('00447911123456')).toBe('+447911123456');
  });

  it('rejects malformed phone numbers', () => {
    expect(normalizePhoneNumber('12345')).toBeNull();
    expect(normalizePhoneNumber('not-a-phone')).toBeNull();
    expect(normalizePhoneNumber('+98 912 123 4567 890123')).toBeNull();
    expect(normalizePhoneNumber('')).toBeNull();
  });

  it('masks phone numbers for logs and API responses', () => {
    expect(maskPhoneNumber('+989121234567')).toBe('+98912***567');
    expect(maskPhoneNumber('+1234')).toBe('***');
  });
});

describe('OtpService', () => {
  it('issues a hashed single-use OTP, verifies it, and never stores plaintext codes', async () => {
    const gateway = new RecordingGateway();
    const service = new OtpService({
      gateway,
      generateCode: () => '123456',
      hashSecret: 'unit-test-secret',
    });

    const request = await service.requestOtp({
      accountId: 'acc-1',
      phoneNumber: '09121234567',
    });
    expect(request.ok).toBe(true);
    if (!request.ok) return;
    expect(request.devCode).toBe('123456');
    expect(request.provider).toBe('console');
    expect(request.phoneNumber).toBe('+989121234567');

    expect(gateway.sent).toHaveLength(1);
    const outbound = gateway.sent[0]!;
    expect(outbound.to).toBe('+989121234567');
    expect(outbound.purpose).toBe('PHONE_VERIFICATION');
    expect(outbound.otpCode).toBe('123456');
    expect(outbound.text).toContain('123456');
    expect(outbound.text).not.toContain('IRR');
    expect(outbound.text).not.toContain('IRT');

    // Internal record only holds an HMAC digest, never the 6-digit code.
    const internal = (service as unknown as { records: Map<string, { codeHash: Buffer }> })
      .records;
    const record = internal.get('acc-1');
    expect(record).toBeDefined();
    expect(record!.codeHash.toString('utf8')).not.toContain('123456');
    expect(record!.codeHash.length).toBe(32);

    const wrong = service.verifyOtp({ accountId: 'acc-1', code: '000000' });
    expect(wrong.ok).toBe(false);
    if (!wrong.ok) {
      expect(wrong.errorCode).toBe('OTP_INVALID');
      expect(wrong.remainingAttempts).toBe(4);
    }

    const verified = service.verifyOtp({ accountId: 'acc-1', code: '123456' });
    expect(verified).toEqual({ ok: true, phoneNumber: '+989121234567' });

    // Single-use: replaying the same code fails.
    const replay = service.verifyOtp({ accountId: 'acc-1', code: '123456' });
    expect(replay.ok).toBe(false);
    if (!replay.ok) expect(replay.errorCode).toBe('OTP_NOT_FOUND');
  });

  it('enforces resend cooldown, expiry, and failed-attempt limits', async () => {
    const gateway = new RecordingGateway();
    let nowMs = Date.parse('2026-12-22T10:00:00.000Z');
    const service = new OtpService({
      gateway,
      generateCode: () => '222333',
      hashSecret: 'unit-test-secret',
      ttlMs: 120_000,
      resendCooldownMs: 60_000,
      maxAttempts: 2,
      now: () => nowMs,
    });

    const first = await service.requestOtp({ accountId: 'acc-2', phoneNumber: '09120000000' });
    expect(first.ok).toBe(true);

    const tooSoon = await service.requestOtp({ accountId: 'acc-2', phoneNumber: '09120000000' });
    expect(tooSoon.ok).toBe(false);
    if (!tooSoon.ok) {
      expect(tooSoon.status).toBe(429);
      expect(tooSoon.errorCode).toBe('OTP_COOLDOWN');
      expect(tooSoon.retryAfterSeconds).toBe(60);
    }

    nowMs += 30_000;
    const halfway = await service.requestOtp({ accountId: 'acc-2', phoneNumber: '09120000000' });
    expect(halfway.ok).toBe(false);
    if (!halfway.ok) expect(halfway.retryAfterSeconds).toBe(30);

    // Two wrong attempts invalidate the OTP entirely.
    const wrong1 = service.verifyOtp({ accountId: 'acc-2', code: '111111' });
    expect(wrong1.ok).toBe(false);
    if (!wrong1.ok) expect(wrong1.remainingAttempts).toBe(1);
    const wrong2 = service.verifyOtp({ accountId: 'acc-2', code: '111112' });
    expect(wrong2.ok).toBe(false);
    if (!wrong2.ok) expect(wrong2.errorCode).toBe('OTP_TOO_MANY_ATTEMPTS');

    // Correct code after invalidation is rejected; resend allowed after cooldown.
    const afterInvalidation = service.verifyOtp({ accountId: 'acc-2', code: '222333' });
    expect(afterInvalidation.ok).toBe(false);
    if (!afterInvalidation.ok) expect(afterInvalidation.errorCode).toBe('OTP_NOT_FOUND');

    nowMs += 31_000;
    const resent = await service.requestOtp({ accountId: 'acc-2', phoneNumber: '09120000000' });
    expect(resent.ok).toBe(true);

    nowMs += 121_000;
    const expired = service.verifyOtp({ accountId: 'acc-2', code: '222333' });
    expect(expired.ok).toBe(false);
    if (!expired.ok) {
      expect(expired.status).toBe(410);
      expect(expired.errorCode).toBe('OTP_EXPIRED');
    }
  });

  it('maps gateway failures to safe errors without starting a cooldown', async () => {
    const gateway = new RecordingGateway();
    const service = new OtpService({ gateway, generateCode: () => '333444' });

    gateway.result = { ok: false, errorCode: 'GATEWAY_REJECTED', errorMessage: 'provider error' };
    const failed = await service.requestOtp({ accountId: 'acc-3', phoneNumber: '09121111111' });
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.status).toBe(502);
      expect(failed.errorCode).toBe('SMS_GATEWAY_UNAVAILABLE');
    }

    // No cooldown remains after a failed send, so the user can retry immediately.
    gateway.result = { ok: true, providerMessageId: 'rec-2' };
    const retried = await service.requestOtp({ accountId: 'acc-3', phoneNumber: '09121111111' });
    expect(retried.ok).toBe(true);

    const notConfigured = new OtpService({
      gateway: new DisabledSmsGateway(),
      generateCode: () => '555666',
    });
    const disabled = await notConfigured.requestOtp({
      accountId: 'acc-4',
      phoneNumber: '09122222222',
    });
    expect(disabled.ok).toBe(false);
    if (!disabled.ok) {
      expect(disabled.status).toBe(503);
      expect(disabled.errorCode).toBe('SMS_GATEWAY_NOT_CONFIGURED');
    }

    const invalid = await service.requestOtp({ accountId: 'acc-3', phoneNumber: 'abc' });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.errorCode).toBe('INVALID_PHONE_NUMBER');
  });

  it('only exposes dev codes when the gateway explicitly allows it', async () => {
    const secureGateway: SmsGateway = {
      providerId: 'kavenegar',
      configured: true,
      exposeDevOtpCode: false,
      sendSms: async () => ({ ok: true, providerMessageId: 'kv-1' }),
    };
    const service = new OtpService({ gateway: secureGateway, generateCode: () => '777888' });
    const result = await service.requestOtp({ accountId: 'acc-5', phoneNumber: '09123333333' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.devCode).toBeUndefined();
      expect('devCode' in result).toBe(false);
    }
  });
});

describe('SMS gateway provider adapters', () => {
  const otpMessage: SmsOutboundMessage = {
    to: '+989121234567',
    text: 'کد تأیید: 111111',
    otpCode: '111111',
    purpose: 'PHONE_VERIFICATION',
  };

  it('selects console in development and disables console in production by default', async () => {
    const dev = createSmsGatewayFromEnv({ NODE_ENV: 'development' });
    expect(dev).toBeInstanceOf(ConsoleSmsGateway);
    expect(dev.configured).toBe(true);
    expect(dev.exposeDevOtpCode).toBe(true);

    const prodDefault = createSmsGatewayFromEnv({ NODE_ENV: 'production' });
    expect(prodDefault).toBeInstanceOf(DisabledSmsGateway);
    expect(prodDefault.configured).toBe(false);

    const prodConsole = createSmsGatewayFromEnv({
      NODE_ENV: 'production',
      SMS_GATEWAY_PROVIDER: 'console',
    });
    expect(prodConsole).toBeInstanceOf(ConsoleSmsGateway);
    expect(prodConsole.configured).toBe(false);
    expect(prodConsole.exposeDevOtpCode).toBe(false);
    const sendResult = await prodConsole.sendSms(otpMessage);
    expect(sendResult.ok).toBe(false);
    expect(sendResult.errorCode).toBe('GATEWAY_NOT_CONFIGURED');

    const prodConsoleForced = createSmsGatewayFromEnv({
      NODE_ENV: 'production',
      SMS_GATEWAY_PROVIDER: 'console',
      SMS_GATEWAY_ALLOW_CONSOLE: 'true',
    });
    expect(prodConsoleForced.configured).toBe(true);
    expect(prodConsoleForced.exposeDevOtpCode).toBe(false);
  });

  it('sends Kavenegar template OTPs via verify/lookup and never leaks the API key', async () => {
    const mock = createFetchMock({
      body: { return: { status: 200, message: 'ok' }, entries: [{ messageid: 42 }] },
    });
    const gateway = createSmsGatewayFromEnv(
      {
        NODE_ENV: 'production',
        SMS_GATEWAY_PROVIDER: 'kavenegar',
        SMS_GATEWAY_API_KEY: 'kavenegar-secret-key',
        SMS_GATEWAY_OTP_TEMPLATE: 'bankmanager-otp',
      },
      mock.fetchImpl,
    );
    expect(gateway).toBeInstanceOf(KavenegarSmsGateway);

    const result = await gateway.sendSms(otpMessage);
    expect(result).toEqual({ ok: true, providerMessageId: '42' });
    expect(mock.calls).toHaveLength(1);
    expect(mock.calls[0]!.url).toBe(
      'https://api.kavenegar.com/v1/kavenegar-secret-key/verify/lookup.json',
    );
    const body = String(mock.calls[0]!.init?.body);
    expect(body).toContain('receptor=%2B989121234567');
    expect(body).toContain('token=111111');
    expect(body).toContain('template=bankmanager-otp');

    const rejectedMock = createFetchMock({
      body: { return: { status: 418, message: 'invalid api key kavenegar-secret-key' } },
    });
    const rejecting = createSmsGatewayFromEnv(
      {
        NODE_ENV: 'production',
        SMS_GATEWAY_PROVIDER: 'kavenegar',
        SMS_GATEWAY_API_KEY: 'kavenegar-secret-key',
      },
      rejectedMock.fetchImpl,
    );
    const rejected = await rejecting.sendSms(otpMessage);
    expect(rejected.ok).toBe(false);
    expect(rejected.errorCode).toBe('GATEWAY_REJECTED');
    expect(rejected.errorMessage ?? '').not.toContain('kavenegar-secret-key');
  });

  it('sends SMS.ir verify requests using the configured template', async () => {
    const mock = createFetchMock({ body: { status: 1, data: { messageId: 99 } } });
    const gateway = createSmsGatewayFromEnv(
      {
        SMS_GATEWAY_PROVIDER: 'smsir',
        SMS_GATEWAY_API_KEY: 'smsir-secret',
        SMS_GATEWAY_OTP_TEMPLATE: '12345',
      },
      mock.fetchImpl,
    );
    expect(gateway).toBeInstanceOf(SmsIrGateway);

    const result = await gateway.sendSms(otpMessage);
    expect(result).toEqual({ ok: true, providerMessageId: '99' });
    expect(mock.calls[0]!.url).toBe('https://api.sms.ir/v1/send/verify');
    const headers = mock.calls[0]!.init?.headers as Record<string, string>;
    expect(headers['x-api-key']).toBe('smsir-secret');
    expect(JSON.parse(String(mock.calls[0]!.init?.body))).toEqual({
      mobile: '989121234567',
      templateId: 12345,
      parameters: [{ name: 'CODE', value: '111111' }],
    });
  });

  it('sends Mellipayamak REST requests', async () => {
    const mock = createFetchMock({ body: { Value: 'rec-1', RetStatus: 1, StrRetStatus: 'Ok' } });
    const gateway = createSmsGatewayFromEnv(
      {
        SMS_GATEWAY_PROVIDER: 'mellipayamak',
        SMS_GATEWAY_USERNAME: 'user',
        SMS_GATEWAY_PASSWORD: 'pass',
        SMS_GATEWAY_SENDER: '50004001',
      },
      mock.fetchImpl,
    );
    expect(gateway).toBeInstanceOf(MellipayamakSmsGateway);

    const result = await gateway.sendSms(otpMessage);
    expect(result).toEqual({ ok: true, providerMessageId: 'rec-1' });
    expect(mock.calls[0]!.url).toBe(
      'https://rest.payamak-panel.com/api/SendSMS/SendSMS',
    );
    expect(JSON.parse(String(mock.calls[0]!.init?.body))).toMatchObject({
      username: 'user',
      to: '989121234567',
      from: '50004001',
      text: otpMessage.text,
    });
  });

  it('sends Twilio messages with basic auth and maps transport errors safely', async () => {
    const mock = createFetchMock({ body: { sid: 'SM123' } });
    const gateway = createSmsGatewayFromEnv(
      {
        SMS_GATEWAY_PROVIDER: 'twilio',
        SMS_GATEWAY_ACCOUNT_SID: 'AC123',
        SMS_GATEWAY_AUTH_TOKEN: 'twilio-secret',
        SMS_GATEWAY_FROM: '+15005550006',
      },
      mock.fetchImpl,
    );
    expect(gateway).toBeInstanceOf(TwilioSmsGateway);

    const result = await gateway.sendSms(otpMessage);
    expect(result).toEqual({ ok: true, providerMessageId: 'SM123' });
    expect(mock.calls[0]!.url).toContain('/Accounts/AC123/Messages.json');
    const headers = mock.calls[0]!.init?.headers as Record<string, string>;
    expect(headers['Authorization']).toMatch(/^Basic /);
    expect(String(mock.calls[0]!.init?.body)).toContain('To=%2B989121234567');

    const timeoutMock = createFetchMock({
      throws: Object.assign(new Error('timed out'), { name: 'TimeoutError' }),
    });
    const failing = createSmsGatewayFromEnv(
      {
        SMS_GATEWAY_PROVIDER: 'twilio',
        SMS_GATEWAY_ACCOUNT_SID: 'AC123',
        SMS_GATEWAY_AUTH_TOKEN: 'twilio-secret',
        SMS_GATEWAY_FROM: '+15005550006',
      },
      timeoutMock.fetchImpl,
    );
    const timedOut = await failing.sendSms(otpMessage);
    expect(timedOut.ok).toBe(false);
    expect(timedOut.errorCode).toBe('GATEWAY_TIMEOUT');

    const networkMock = createFetchMock({ throws: new TypeError('fetch failed') });
    const networkFailing = createSmsGatewayFromEnv(
      {
        SMS_GATEWAY_PROVIDER: 'twilio',
        SMS_GATEWAY_ACCOUNT_SID: 'AC123',
        SMS_GATEWAY_AUTH_TOKEN: 'twilio-secret',
        SMS_GATEWAY_FROM: '+15005550006',
      },
      networkMock.fetchImpl,
    );
    const networkError = await networkFailing.sendSms(otpMessage);
    expect(networkError.ok).toBe(false);
    expect(networkError.errorCode).toBe('GATEWAY_NETWORK_ERROR');
  });

  it('reports missing credentials as not configured without making network calls', async () => {
    const mock = createFetchMock({ body: {} });
    const gateway = createSmsGatewayFromEnv(
      { SMS_GATEWAY_PROVIDER: 'kavenegar', SMS_GATEWAY_API_KEY: '' },
      mock.fetchImpl,
    );
    expect(gateway.configured).toBe(false);
    const result = await gateway.sendSms(otpMessage);
    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe('GATEWAY_NOT_CONFIGURED');
    expect(mock.calls).toHaveLength(0);

    const unknown = createSmsGatewayFromEnv({ SMS_GATEWAY_PROVIDER: 'unknown-provider' });
    expect(unknown).toBeInstanceOf(DisabledSmsGateway);
  });
});

describe('Phone OTP API endpoints', () => {
  let baseUrl = '';
  let closeServer: () => Promise<void>;
  let gateway: ConsoleSmsGateway;

  beforeAll(async () => {
    const store = new MinimalAuthLicenseStore(':memory:');
    const sessions = new SessionTokenService('test-session-secret-with-at-least-32-chars');
    const signer = new Ed25519LicenseSigner({ keyId: 'bm-ed25519-test-1' });
    gateway = new ConsoleSmsGateway({
      enabled: true,
      exposeDevCode: true,
      captureOutbox: true,
      log: () => undefined,
    });
    const otpService = new OtpService({
      gateway,
      generateCode: () => '654321',
      hashSecret: 'api-test-otp-secret',
    });

    const app = express();
    app.use(
      '/api',
      createApiRouter({ store, sessions, signer, smsGateway: gateway, otpService }),
    );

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

  async function register(email: string, phoneNumber?: string): Promise<string> {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'StrongPassword#2026',
        ...(phoneNumber !== undefined ? { phoneNumber } : {}),
      }),
    });
    expect(res.status).toBe(201);
    const json = (await res.json()) as { accessToken: string };
    return json.accessToken;
  }

  it('exposes gateway status without secrets and reports health metadata', async () => {
    const statusRes = await fetch(`${baseUrl}/api/sms-gateway/status`);
    expect(statusRes.status).toBe(200);
    const raw = await statusRes.text();
    expect(raw).not.toContain('apiKey');
    expect(raw).not.toContain('secret');
    expect(raw).not.toContain('0912');
    const status = JSON.parse(raw) as Record<string, unknown>;
    expect(status['provider']).toBe('console');
    expect(status['configured']).toBe(true);
    expect(status['storesFinancialData']).toBe(false);
    expect(status['maxVerifyAttempts']).toBe(5);

    const health = (await (await fetch(`${baseUrl}/api/health`)).json()) as {
      smsGateway: { provider: string; configured: boolean };
    };
    expect(health.smsGateway).toEqual({ provider: 'console', configured: true });
  });

  it('requests, throttles, and verifies a phone OTP end to end', async () => {
    const token = await register('otp-user@example.com', '09121234567');
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    // Unauthenticated requests are rejected.
    const unauth = await fetch(`${baseUrl}/api/auth/phone/request-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(unauth.status).toBe(401);

    // Financial fields are rejected before reaching OTP logic.
    const financialRes = await fetch(`${baseUrl}/api/auth/phone/request-otp`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ rawSms: 'برداشت 100000 ریال' }),
    });
    expect(financialRes.status).toBe(400);
    expect(((await financialRes.json()) as { error: string }).error).toBe(
      'FINANCIAL_DATA_REJECTED',
    );

    const requestRes = await fetch(`${baseUrl}/api/auth/phone/request-otp`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({}),
    });
    expect(requestRes.status).toBe(200);
    const requested = (await requestRes.json()) as {
      ok: boolean;
      devCode?: string;
      maskedPhone: string;
      provider: string;
      expiresAt: string;
      resendAfterSeconds: number;
    };
    expect(requested.ok).toBe(true);
    expect(requested.devCode).toBe('654321');
    expect(requested.maskedPhone).toBe('+98912***567');
    expect(requested.provider).toBe('console');
    expect(requested.resendAfterSeconds).toBe(60);
    expect(Date.parse(requested.expiresAt)).toBeGreaterThan(Date.now());

    // Outbound SMS contained only the OTP, never financial data.
    const lastOutbound = gateway.getOutbox().at(-1);
    expect(lastOutbound?.to).toBe('+989121234567');
    expect(lastOutbound?.text).toContain('654321');

    // Immediate resend is throttled with Retry-After.
    const cooldownRes = await fetch(`${baseUrl}/api/auth/phone/request-otp`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({}),
    });
    expect(cooldownRes.status).toBe(429);
    expect(cooldownRes.headers.get('Retry-After')).toBe('60');
    const cooldown = (await cooldownRes.json()) as {
      error: string;
      retryAfterSeconds: number;
    };
    expect(cooldown.error).toBe('OTP_COOLDOWN');
    expect(cooldown.retryAfterSeconds).toBe(60);

    // Wrong code returns remaining attempts.
    const wrongRes = await fetch(`${baseUrl}/api/auth/phone/verify-otp`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ code: '000000' }),
    });
    expect(wrongRes.status).toBe(400);
    const wrong = (await wrongRes.json()) as {
      error: string;
      remainingAttempts: number;
    };
    expect(wrong.error).toBe('OTP_INVALID');
    expect(wrong.remainingAttempts).toBe(4);

    // Malformed codes are rejected by validation.
    const malformedRes = await fetch(`${baseUrl}/api/auth/phone/verify-otp`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ code: '12ab' }),
    });
    expect(malformedRes.status).toBe(400);
    expect(((await malformedRes.json()) as { error: string }).error).toBe('VALIDATION_ERROR');

    // Correct code verifies the phone number and persists it on the profile.
    const verifyRes = await fetch(`${baseUrl}/api/auth/phone/verify-otp`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ code: '654321' }),
    });
    expect(verifyRes.status).toBe(200);
    const verified = (await verifyRes.json()) as {
      ok: boolean;
      user: { phoneNumber: string; phoneVerified: boolean };
    };
    expect(verified.ok).toBe(true);
    expect(verified.user.phoneNumber).toBe('+989121234567');
    expect(verified.user.phoneVerified).toBe(true);

    // Session profile reflects verification.
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(meRes.status).toBe(200);
    expect(((await meRes.json()) as { user: { phoneVerified: boolean } }).user.phoneVerified).toBe(
      true,
    );

    // Codes are single-use.
    const replayRes = await fetch(`${baseUrl}/api/auth/phone/verify-otp`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ code: '654321' }),
    });
    expect(replayRes.status).toBe(400);
    expect(((await replayRes.json()) as { error: string }).error).toBe('OTP_NOT_FOUND');
  });

  it('requires a phone number when the account has none and allows supplying one with the OTP request', async () => {
    const token = await register('no-phone-user@example.com');
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    const missingRes = await fetch(`${baseUrl}/api/auth/phone/request-otp`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({}),
    });
    expect(missingRes.status).toBe(400);
    expect(((await missingRes.json()) as { error: string }).error).toBe(
      'PHONE_NUMBER_REQUIRED',
    );

    const supplyRes = await fetch(`${baseUrl}/api/auth/phone/request-otp`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ phoneNumber: '۰۹۱۲۹۹۹۸۸۷۷' }),
    });
    expect(supplyRes.status).toBe(200);
    const supplied = (await supplyRes.json()) as { maskedPhone: string; devCode?: string };
    expect(supplied.maskedPhone).toBe('+98912***877');

    // Phone number is not updated until the code is actually verified.
    const meBefore = (await (
      await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
    ).json()) as { user: { phoneNumber?: string; phoneVerified: boolean } };
    expect(meBefore.user.phoneNumber).toBeUndefined();
    expect(meBefore.user.phoneVerified).toBe(false);

    const verifyRes = await fetch(`${baseUrl}/api/auth/phone/verify-otp`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ code: supplied.devCode }),
    });
    expect(verifyRes.status).toBe(200);
    const verified = (await verifyRes.json()) as {
      user: { phoneNumber: string; phoneVerified: boolean };
    };
    expect(verified.user.phoneNumber).toBe('+989129998877');
    expect(verified.user.phoneVerified).toBe(true);
  });
});
