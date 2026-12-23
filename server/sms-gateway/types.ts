/**
 * SMS Gateway contracts (Phase 10).
 *
 * Privacy boundary: the gateway is used ONLY for identity-related transactional
 * messages (currently 6-digit phone-verification OTP codes). Raw banking SMS,
 * amounts, balances, transaction descriptions, and card numbers must NEVER be
 * passed to `sendSms` and are never persisted by the gateway layer.
 */

export type SmsGatewayProviderId =
  | 'console'
  | 'kavenegar'
  | 'smsir'
  | 'mellipayamak'
  | 'twilio'
  | 'disabled';

export type SmsGatewayPurpose = 'PHONE_VERIFICATION';

export interface SmsOutboundMessage {
  /** Normalized E.164-style recipient phone number (e.g. +989121234567). */
  readonly to: string;
  /** Full transactional text for providers that send raw messages. */
  readonly text: string;
  /** 6-digit OTP code for providers configured with template/verify endpoints. */
  readonly otpCode?: string;
  readonly purpose: SmsGatewayPurpose;
}

export type SmsGatewayErrorCode =
  | 'GATEWAY_NOT_CONFIGURED'
  | 'GATEWAY_TIMEOUT'
  | 'GATEWAY_NETWORK_ERROR'
  | 'GATEWAY_REJECTED'
  | 'GATEWAY_BAD_RESPONSE';

export interface SmsGatewaySendResult {
  readonly ok: boolean;
  readonly providerMessageId?: string;
  readonly errorCode?: SmsGatewayErrorCode;
  readonly errorMessage?: string;
}

export interface SmsGateway {
  readonly providerId: SmsGatewayProviderId;
  /** True only when credentials/settings required by the provider are present. */
  readonly configured: boolean;
  /** True ONLY for the development console provider outside production. */
  readonly exposeDevOtpCode: boolean;
  sendSms(message: SmsOutboundMessage): Promise<SmsGatewaySendResult>;
}

/** Safe-to-expose gateway metadata (no secrets, no phone numbers). */
export interface SmsGatewayPublicStatus {
  readonly provider: SmsGatewayProviderId;
  readonly configured: boolean;
  readonly otpTtlSeconds: number;
  readonly resendCooldownSeconds: number;
  readonly maxVerifyAttempts: number;
  readonly storesFinancialData: false;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
