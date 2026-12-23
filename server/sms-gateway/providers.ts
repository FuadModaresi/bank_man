import { maskPhoneNumber } from './phone.ts';
import type {
  FetchLike,
  SmsGateway,
  SmsGatewayProviderId,
  SmsGatewaySendResult,
  SmsOutboundMessage,
} from './types.ts';

const GATEWAY_TIMEOUT_MS = 10_000;
const NOT_CONFIGURED_MESSAGE = 'درگاه پیامک روی سرور پیکربندی نشده است.';

function notConfigured(): SmsGatewaySendResult {
  return {
    ok: false,
    errorCode: 'GATEWAY_NOT_CONFIGURED',
    errorMessage: NOT_CONFIGURED_MESSAGE,
  };
}

function rejectedRequest(provider: string, status: number): SmsGatewaySendResult {
  return {
    ok: false,
    errorCode: 'GATEWAY_REJECTED',
    errorMessage: `${provider} rejected the SMS request (HTTP ${status}).`,
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

function readString(record: Record<string, unknown> | null, key: string): string | undefined {
  if (record === null) return undefined;
  const value = record[key];
  if (typeof value === 'string' && value.trim().length > 0) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function readNumber(record: Record<string, unknown> | null, key: string): number | undefined {
  if (record === null) return undefined;
  const value = record[key];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim());
  return undefined;
}

interface HttpJsonResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly data: unknown;
}

type FetchJsonOutcome =
  | { readonly kind: 'response'; readonly response: HttpJsonResponse }
  | { readonly kind: 'failure'; readonly result: SmsGatewaySendResult };

async function fetchJson(
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit,
): Promise<FetchJsonOutcome> {
  try {
    const response = await fetchImpl(url, {
      ...init,
      signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
    });
    let data: unknown = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    return {
      kind: 'response',
      response: { ok: response.ok, status: response.status, data },
    };
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    if (name === 'TimeoutError' || name === 'AbortError') {
      return {
        kind: 'failure',
        result: {
          ok: false,
          errorCode: 'GATEWAY_TIMEOUT',
          errorMessage: 'SMS gateway request timed out.',
        },
      };
    }
    return {
      kind: 'failure',
      result: {
        ok: false,
        errorCode: 'GATEWAY_NETWORK_ERROR',
        errorMessage: 'SMS gateway network request failed.',
      },
    };
  }
}

// ---------------------------------------------------------------------------
// Console (development / test only)
// ---------------------------------------------------------------------------

export interface ConsoleSmsGatewayOptions {
  readonly enabled?: boolean | undefined;
  /**
   * When true, the 6-digit OTP is logged and `exposeDevOtpCode` is enabled.
   * MUST stay false in production.
   */
  readonly exposeDevCode?: boolean | undefined;
  readonly log?: ((line: string) => void) | undefined;
  readonly captureOutbox?: boolean | undefined;
}

/**
 * Development-only gateway: never calls an external API.
 * In production `createSmsGatewayFromEnv` disables it unless explicitly overridden,
 * and it never exposes OTP codes outside non-production environments.
 */
export class ConsoleSmsGateway implements SmsGateway {
  readonly providerId: SmsGatewayProviderId = 'console';
  readonly configured: boolean;
  readonly exposeDevOtpCode: boolean;
  private readonly log: (line: string) => void;
  private readonly captureOutbox: boolean;
  private readonly outbox: SmsOutboundMessage[] = [];

  constructor(options: ConsoleSmsGatewayOptions = {}) {
    this.configured = options.enabled ?? true;
    this.exposeDevOtpCode = this.configured && (options.exposeDevCode ?? false);
    this.captureOutbox = options.captureOutbox ?? false;
    this.log =
      options.log ??
      ((line: string) => {
        if (process.env['NODE_ENV'] !== 'test') {
          console.info(line);
        }
      });
  }

  /** Test helper — never exposed through HTTP endpoints. */
  getOutbox(): readonly SmsOutboundMessage[] {
    return this.outbox;
  }

  async sendSms(message: SmsOutboundMessage): Promise<SmsGatewaySendResult> {
    if (!this.configured) return notConfigured();

    if (this.captureOutbox) {
      this.outbox.push(message);
      if (this.outbox.length > 20) this.outbox.shift();
    }

    const recipient = maskPhoneNumber(message.to);
    if (this.exposeDevOtpCode && message.otpCode !== undefined) {
      this.log(`[sms-gateway:console] to=${recipient} code=${message.otpCode} (dev only)`);
    } else {
      this.log(`[sms-gateway:console] to=${recipient} (message content omitted)`);
    }

    return {
      ok: true,
      providerMessageId: `console-${Date.now()}`,
    };
  }
}

// ---------------------------------------------------------------------------
// Disabled (production guard / unknown provider)
// ---------------------------------------------------------------------------

export class DisabledSmsGateway implements SmsGateway {
  readonly providerId: SmsGatewayProviderId = 'disabled';
  readonly configured = false;
  readonly exposeDevOtpCode = false;

  async sendSms(_message: SmsOutboundMessage): Promise<SmsGatewaySendResult> {
    return notConfigured();
  }
}

// ---------------------------------------------------------------------------
// Kavenegar (Iran) — https://kavenegar.com
// ---------------------------------------------------------------------------

export interface KavenegarGatewayOptions {
  readonly apiKey?: string | undefined;
  readonly sender?: string | undefined;
  readonly otpTemplate?: string | undefined;
  readonly fetchImpl?: FetchLike | undefined;
}

export class KavenegarSmsGateway implements SmsGateway {
  readonly providerId: SmsGatewayProviderId = 'kavenegar';
  readonly configured: boolean;
  readonly exposeDevOtpCode = false;
  private readonly apiKey: string;
  private readonly sender: string | undefined;
  private readonly otpTemplate: string | undefined;
  private readonly fetchImpl: FetchLike;

  constructor(options: KavenegarGatewayOptions = {}) {
    this.apiKey = options.apiKey?.trim() ?? '';
    this.sender = options.sender?.trim();
    this.otpTemplate = options.otpTemplate?.trim();
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.configured = this.apiKey.length > 0;
  }

  async sendSms(message: SmsOutboundMessage): Promise<SmsGatewaySendResult> {
    if (!this.configured) return notConfigured();

    const baseUrl = `https://api.kavenegar.com/v1/${encodeURIComponent(this.apiKey)}`;
    const useTemplate =
      this.otpTemplate !== undefined &&
      this.otpTemplate.length > 0 &&
      message.otpCode !== undefined;

    const form = new URLSearchParams();
    form.set('receptor', message.to);

    let url: string;
    if (useTemplate) {
      url = `${baseUrl}/verify/lookup.json`;
      form.set('token', message.otpCode ?? '');
      form.set('template', this.otpTemplate ?? '');
    } else {
      url = `${baseUrl}/sms/send.json`;
      form.set('message', message.text);
      if (this.sender !== undefined && this.sender.length > 0) {
        form.set('sender', this.sender);
      }
    }

    const outcome = await fetchJson(this.fetchImpl, url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8' },
      body: form.toString(),
    });
    if (outcome.kind === 'failure') return outcome.result;

    const { ok, status, data } = outcome.response;
    if (!ok) return rejectedRequest('Kavenegar', status);

    const root = asRecord(data);
    const meta = asRecord(root?.['return']);
    const metaStatus = readNumber(meta, 'status');
    if (metaStatus !== 200) {
      return {
        ok: false,
        errorCode: 'GATEWAY_REJECTED',
        errorMessage: `Kavenegar rejected the SMS request (status ${metaStatus ?? 'unknown'}).`,
      };
    }

    const entries = root?.['entries'];
    const firstEntry = Array.isArray(entries) ? asRecord(entries[0]) : null;
    const messageId = readString(firstEntry, 'messageid');
    return messageId !== undefined
      ? { ok: true, providerMessageId: messageId }
      : { ok: true };
  }
}

// ---------------------------------------------------------------------------
// SMS.ir (Iran) — https://sms.ir
// ---------------------------------------------------------------------------

export interface SmsIrGatewayOptions {
  readonly apiKey?: string | undefined;
  readonly templateId?: string | undefined;
  readonly lineNumber?: string | undefined;
  readonly fetchImpl?: FetchLike | undefined;
}

export class SmsIrGateway implements SmsGateway {
  readonly providerId: SmsGatewayProviderId = 'smsir';
  readonly configured: boolean;
  readonly exposeDevOtpCode = false;
  private readonly apiKey: string;
  private readonly templateId: string | undefined;
  private readonly lineNumber: string | undefined;
  private readonly fetchImpl: FetchLike;

  constructor(options: SmsIrGatewayOptions = {}) {
    this.apiKey = options.apiKey?.trim() ?? '';
    this.templateId = options.templateId?.trim();
    this.lineNumber = options.lineNumber?.trim();
    this.fetchImpl = options.fetchImpl ?? fetch;
    const hasTemplate = this.templateId !== undefined && this.templateId.length > 0;
    const hasLine = this.lineNumber !== undefined && this.lineNumber.length > 0;
    this.configured = this.apiKey.length > 0 && (hasTemplate || hasLine);
  }

  async sendSms(message: SmsOutboundMessage): Promise<SmsGatewaySendResult> {
    if (!this.configured) return notConfigured();

    const mobile = message.to.replace(/^\+/, '');
    const headers: Record<string, string> = {
      'x-api-key': this.apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };

    const useVerify =
      this.templateId !== undefined &&
      this.templateId.length > 0 &&
      message.otpCode !== undefined;

    let url: string;
    let body: string;
    if (useVerify) {
      url = 'https://api.sms.ir/v1/send/verify';
      body = JSON.stringify({
        mobile,
        templateId: Number(this.templateId),
        parameters: [{ name: 'CODE', value: message.otpCode }],
      });
    } else {
      url = 'https://api.sms.ir/v1/send/bulk';
      body = JSON.stringify({
        lineNumber: this.lineNumber ?? '',
        messageText: message.text,
        mobiles: [mobile],
      });
    }

    const outcome = await fetchJson(this.fetchImpl, url, {
      method: 'POST',
      headers,
      body,
    });
    if (outcome.kind === 'failure') return outcome.result;

    const { ok, status, data } = outcome.response;
    if (!ok) return rejectedRequest('SMS.ir', status);

    const root = asRecord(data);
    const apiStatus = readNumber(root, 'status');
    if (apiStatus !== 1) {
      return {
        ok: false,
        errorCode: 'GATEWAY_REJECTED',
        errorMessage: `SMS.ir rejected the SMS request (status ${apiStatus ?? 'unknown'}).`,
      };
    }

    const payload = asRecord(root?.['data']);
    const messageId = readString(payload, 'messageId');
    return messageId !== undefined
      ? { ok: true, providerMessageId: messageId }
      : { ok: true };
  }
}

// ---------------------------------------------------------------------------
// Mellipayamak (Iran) — https://www.mellipayamak.com
// ---------------------------------------------------------------------------

export interface MellipayamakGatewayOptions {
  readonly username?: string | undefined;
  readonly password?: string | undefined;
  readonly sender?: string | undefined;
  readonly fetchImpl?: FetchLike | undefined;
}

export class MellipayamakSmsGateway implements SmsGateway {
  readonly providerId: SmsGatewayProviderId = 'mellipayamak';
  readonly configured: boolean;
  readonly exposeDevOtpCode = false;
  private readonly username: string;
  private readonly password: string;
  private readonly sender: string;
  private readonly fetchImpl: FetchLike;

  constructor(options: MellipayamakGatewayOptions = {}) {
    this.username = options.username?.trim() ?? '';
    this.password = options.password?.trim() ?? '';
    this.sender = options.sender?.trim() ?? '';
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.configured =
      this.username.length > 0 && this.password.length > 0 && this.sender.length > 0;
  }

  async sendSms(message: SmsOutboundMessage): Promise<SmsGatewaySendResult> {
    if (!this.configured) return notConfigured();

    const outcome = await fetchJson(
      this.fetchImpl,
      'https://rest.payamak-panel.com/api/SendSMS/SendSMS',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          username: this.username,
          password: this.password,
          to: message.to.replace(/^\+/, ''),
          from: this.sender,
          text: message.text,
          isFlash: false,
        }),
      },
    );
    if (outcome.kind === 'failure') return outcome.result;

    const { ok, status, data } = outcome.response;
    if (!ok) return rejectedRequest('Mellipayamak', status);

    const root = asRecord(data);
    const retStatus = readNumber(root, 'RetStatus');
    if (retStatus !== 1) {
      return {
        ok: false,
        errorCode: 'GATEWAY_REJECTED',
        errorMessage: `Mellipayamak rejected the SMS request (status ${retStatus ?? 'unknown'}).`,
      };
    }

    const recId = readString(root, 'Value');
    return recId !== undefined ? { ok: true, providerMessageId: recId } : { ok: true };
  }
}

// ---------------------------------------------------------------------------
// Twilio (International) — https://www.twilio.com
// ---------------------------------------------------------------------------

export interface TwilioGatewayOptions {
  readonly accountSid?: string | undefined;
  readonly authToken?: string | undefined;
  readonly from?: string | undefined;
  readonly fetchImpl?: FetchLike | undefined;
}

export class TwilioSmsGateway implements SmsGateway {
  readonly providerId: SmsGatewayProviderId = 'twilio';
  readonly configured: boolean;
  readonly exposeDevOtpCode = false;
  private readonly accountSid: string;
  private readonly authToken: string;
  private readonly from: string;
  private readonly fetchImpl: FetchLike;

  constructor(options: TwilioGatewayOptions = {}) {
    this.accountSid = options.accountSid?.trim() ?? '';
    this.authToken = options.authToken?.trim() ?? '';
    this.from = options.from?.trim() ?? '';
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.configured =
      this.accountSid.length > 0 && this.authToken.length > 0 && this.from.length > 0;
  }

  async sendSms(message: SmsOutboundMessage): Promise<SmsGatewaySendResult> {
    if (!this.configured) return notConfigured();

    const form = new URLSearchParams();
    form.set('To', message.to);
    form.set('From', this.from);
    form.set('Body', message.text);

    const outcome = await fetchJson(
      this.fetchImpl,
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(this.accountSid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${this.accountSid}:${this.authToken}`, 'utf8').toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8',
        },
        body: form.toString(),
      },
    );
    if (outcome.kind === 'failure') return outcome.result;

    const { ok, status, data } = outcome.response;
    if (!ok) return rejectedRequest('Twilio', status);

    const root = asRecord(data);
    const sid = readString(root, 'sid');
    return sid !== undefined ? { ok: true, providerMessageId: sid } : { ok: true };
  }
}
