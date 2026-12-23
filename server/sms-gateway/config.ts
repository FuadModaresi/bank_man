import {
  ConsoleSmsGateway,
  DisabledSmsGateway,
  KavenegarSmsGateway,
  MellipayamakSmsGateway,
  SmsIrGateway,
  TwilioSmsGateway,
} from './providers.ts';
import type { FetchLike, SmsGateway } from './types.ts';

export type SmsGatewayEnv = Readonly<Record<string, string | undefined>>;

function readEnv(env: SmsGatewayEnv, key: string): string | undefined {
  const value = env[key];
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Builds the SMS gateway selected by `SMS_GATEWAY_PROVIDER`:
 *  - `console` (default outside production) — logs masked recipient, no network call
 *  - `kavenegar` — KAVENEGAR via `SMS_GATEWAY_API_KEY` (+ optional template / sender)
 *  - `smsir` — SMS.ir via `SMS_GATEWAY_API_KEY` + template or line number
 *  - `mellipayamak` — via `SMS_GATEWAY_USERNAME` + `SMS_GATEWAY_PASSWORD` + sender
 *  - `twilio` — via `SMS_GATEWAY_ACCOUNT_SID` + `SMS_GATEWAY_AUTH_TOKEN` + from
 *
 * In production the console provider is disabled unless
 * `SMS_GATEWAY_ALLOW_CONSOLE=true`, so OTPs are never silently dropped.
 */
export function createSmsGatewayFromEnv(
  env: SmsGatewayEnv = process.env,
  fetchImpl: FetchLike = fetch,
): SmsGateway {
  const isProduction = readEnv(env, 'NODE_ENV') === 'production';
  const requested = readEnv(env, 'SMS_GATEWAY_PROVIDER')?.toLowerCase();
  const provider = requested ?? (isProduction ? 'disabled' : 'console');
  const allowConsole = readEnv(env, 'SMS_GATEWAY_ALLOW_CONSOLE') === 'true';

  switch (provider) {
    case 'console':
      return new ConsoleSmsGateway({
        enabled: !isProduction || allowConsole,
        exposeDevCode: !isProduction,
      });
    case 'kavenegar':
      return new KavenegarSmsGateway({
        apiKey: readEnv(env, 'SMS_GATEWAY_API_KEY'),
        sender: readEnv(env, 'SMS_GATEWAY_SENDER'),
        otpTemplate: readEnv(env, 'SMS_GATEWAY_OTP_TEMPLATE'),
        fetchImpl,
      });
    case 'smsir':
      return new SmsIrGateway({
        apiKey: readEnv(env, 'SMS_GATEWAY_API_KEY'),
        templateId: readEnv(env, 'SMS_GATEWAY_OTP_TEMPLATE'),
        lineNumber: readEnv(env, 'SMS_GATEWAY_SENDER'),
        fetchImpl,
      });
    case 'mellipayamak':
      return new MellipayamakSmsGateway({
        username: readEnv(env, 'SMS_GATEWAY_USERNAME'),
        password: readEnv(env, 'SMS_GATEWAY_PASSWORD'),
        sender: readEnv(env, 'SMS_GATEWAY_SENDER'),
        fetchImpl,
      });
    case 'twilio':
      return new TwilioSmsGateway({
        accountSid: readEnv(env, 'SMS_GATEWAY_ACCOUNT_SID'),
        authToken: readEnv(env, 'SMS_GATEWAY_AUTH_TOKEN'),
        from: readEnv(env, 'SMS_GATEWAY_FROM'),
        fetchImpl,
      });
    default:
      return new DisabledSmsGateway();
  }
}
