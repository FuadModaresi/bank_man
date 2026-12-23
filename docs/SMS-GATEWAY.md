# SMS Gateway & Phone Verification (Phase 10)

Bank Manager's server has an outbound, provider-agnostic **SMS gateway** used only for
proving ownership of a user's phone number with a 6-digit one-time password (OTP).

> **Privacy boundary:** The gateway never receives banking SMS, transaction amounts,
> balances, descriptions, card/account numbers (PAN/IBAN), database files, or backups.
> OTP records exist only in server memory and store an HMAC-SHA256 digest of the code,
> never the plaintext code. The API router's global forbidden-financial-field guard
> applies to every OTP request body as well (see `docs/ARCHITECTURE.md`).

## Architecture

```text
AuthLicenseView / PhoneVerificationCard
        │  POST /api/auth/phone/request-otp   (Bearer session)
        │  POST /api/auth/phone/verify-otp
        ▼
server/api-router.ts
  ├─ authRateLimit + requireAuth
  ├─ forbidden financial field guard
  ├─ zod validation (packages/validation)
  └─ OtpService (server/sms-gateway/otp-service.ts)
        ├─ normalizePhoneNumber()  → E.164 (+98…)
        ├─ HMAC-SHA256 code digest (memory only)
        ├─ TTL / resend cooldown / max attempts / bounded pending records
        └─ SmsGateway adapter (server/sms-gateway/providers.ts)
              ├─ ConsoleSmsGateway      (development / tests)
              ├─ KavenegarSmsGateway    (verify/lookup template or sms/send)
              ├─ SmsIrGateway           (send/verify template or send/bulk)
              ├─ MellipayamakSmsGateway (REST SendSMS)
              └─ TwilioSmsGateway       (Messages API)
```

Files:

| Path | Purpose |
| --- | --- |
| `server/sms-gateway/types.ts` | Provider and message contracts (`SmsGateway`, `SmsOutboundMessage`). |
| `server/sms-gateway/phone.ts` | Persian/Arabic digit normalization, E.164 conversion, log masking. |
| `server/sms-gateway/providers.ts` | Console, disabled, Kavenegar, SMS.ir, Mellipayamak, Twilio adapters with 10s timeout and safe error mapping. |
| `server/sms-gateway/config.ts` | `createSmsGatewayFromEnv()` provider selection and credential wiring. |
| `server/sms-gateway/otp-service.ts` | `OtpService`: hashed single-use OTPs, expiry, cooldowns, attempt limits. |
| `server/api-router.ts` | Phone-verification endpoints and gateway status endpoint. |
| `packages/validation/src/schemas.ts` | `phoneNumberSchema`, `otpCodeSchema`, request schemas. |
| `src/components/ui/PhoneVerificationCard.tsx` | Persian RTL OTP request/verify UI inside the account & license view. |
| `server/tests/sms-gateway.test.ts` | Provider adapters, OTP lifecycle, privacy and API tests. |

## Configuration

All settings come from environment variables (see `.env.example`):

| Variable | Description |
| --- | --- |
| `SMS_GATEWAY_PROVIDER` | `console` (default in non-production), `kavenegar`, `smsir`, `mellipayamak`, `twilio`, or `disabled` (default in production). |
| `SMS_GATEWAY_API_KEY` | API key for Kavenegar or SMS.ir. |
| `SMS_GATEWAY_SENDER` | Sender line for Mellipayamak bulk, SMS.ir bulk (`lineNumber`), or optional Kavenegar sender. |
| `SMS_GATEWAY_OTP_TEMPLATE` | Kavenegar verify template name or SMS.ir `templateId`. Recommended for Iranian providers. |
| `SMS_GATEWAY_USERNAME` / `SMS_GATEWAY_PASSWORD` | Mellipayamak credentials. |
| `SMS_GATEWAY_ACCOUNT_SID` / `SMS_GATEWAY_AUTH_TOKEN` / `SMS_GATEWAY_FROM` | Twilio credentials and sender number. |
| `SMS_OTP_HASH_SECRET` | HMAC secret for hashing OTPs in memory. Falls back to `SESSION_SECRET`; random ephemeral key if neither is set. |
| `SMS_OTP_TTL_SECONDS` | Code validity window (default `120`). |
| `SMS_OTP_RESEND_COOLDOWN_SECONDS` | Per-account minimum interval between sends (default `60`). |
| `SMS_OTP_MAX_ATTEMPTS` | Failed verification attempts before the code is invalidated (default `5`). |
| `SMS_GATEWAY_ALLOW_CONSOLE` | In production, must be `true` to explicitly enable the logging console provider (no real SMS is sent). |

### Provider notes

- **console** (development/tests): logs only the masked phone number (`+98912***567`).
  Outside production it also returns a `devCode` in the request-OTP response and logs
  the code so developers can complete verification locally. In production it is disabled
  by default, never exposes `devCode`, and sends no SMS.
- **kavenegar**: uses `/verify/lookup.json` with `SMS_GATEWAY_OTP_TEMPLATE` when set
  (token = OTP), otherwise `/sms/send.json` with the full message.
- **smsir**: uses `POST https://api.sms.ir/v1/send/verify` when `SMS_GATEWAY_OTP_TEMPLATE`
  is set, otherwise `/v1/send/bulk` with `SMS_GATEWAY_SENDER` as `lineNumber`.
- **mellipayamak**: `POST https://rest.payamak-panel.com/api/SendSMS/SendSMS`.
- **twilio**: `POST https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json`
  with Basic auth.

Provider errors are mapped to `GATEWAY_TIMEOUT`, `GATEWAY_NETWORK_ERROR`,
`GATEWAY_REJECTED`, or `GATEWAY_NOT_CONFIGURED`; secret values and raw provider
responses never reach clients or logs.

## API

All endpoints use `Cache-Control: no-store` (router default) and reject unknown
fields. Errors use `{ "error": "CODE", "message": "پیام فارسی" }`.

### `GET /api/sms-gateway/status`

Safe public metadata (no secrets, no phone numbers):

```json
{
  "provider": "console",
  "configured": true,
  "otpTtlSeconds": 120,
  "resendCooldownSeconds": 60,
  "maxVerifyAttempts": 5,
  "storesFinancialData": false
}
```

### `POST /api/auth/phone/request-otp`

Requires `Authorization: Bearer <session>`. Body (strict):

```json
{ "phoneNumber": "09121234567" }
```

`phoneNumber` is optional when the account already has one saved; if supplied, it
is validated, normalized to E.164 (Persian/Arabic digits and `+98`/`0098` accepted),
and only persisted on the profile **after** successful verification. Non-production
console provider additionally returns `devCode`.

Responses: `200` `{ ok, maskedPhone, expiresAt, resendAfterSeconds, provider, devCode? }`,
`400` `VALIDATION_ERROR` / `PHONE_NUMBER_REQUIRED`, `401` unauthorized,
`429` `OTP_COOLDOWN` with `Retry-After` and `retryAfterSeconds`,
`502` `SMS_GATEWAY_UNAVAILABLE`, `503` `SMS_GATEWAY_NOT_CONFIGURED`.

### `POST /api/auth/phone/verify-otp`

Requires `Authorization: Bearer <session>`. Body (strict): `{ "code": "123456" }`.

Responses: `200` `{ ok: true, user }` where `user.phoneVerified === true` and
`user.phoneNumber` is the verified E.164 number; `400` `OTP_INVALID` with
`remainingAttempts`, `OTP_NOT_FOUND`, `VALIDATION_ERROR`; `410` `OTP_EXPIRED`;
`429` `OTP_TOO_MANY_ATTEMPTS` (code invalidated).

## Security properties

- OTPs generated with `crypto.randomInt` (uniform 6-digit code).
- Only an HMAC-SHA256 digest keyed by a server secret is stored, scoped to
  `accountId | phoneNumber | code`; comparison uses `crypto.timingSafeEqual`.
- Single use: a successful verification deletes the record, so replay fails.
- Expiry (`SMS_OTP_TTL_SECONDS`) and attempt limit (`SMS_OTP_MAX_ATTEMPTS`) enforced.
- Per-account resend cooldown (`SMS_OTP_RESEND_COOLDOWN_SECONDS`) throttles SMS pumping;
  in-flight sends are protected by an `inFlight` flag.
- Pending records are bounded (`5000`) and expired records pruned.
- The router's auth rate limiter also applies to both endpoints.
- Message text contains only the OTP and a do-not-share warning; no financial context.

## Verification flow

1. The signed-in user enters or confirms their phone number in **حساب و لایسنس →
   تأیید شماره موبایل با درگاه پیامک**.
2. Server normalizes the number, stores a hashed OTP in memory, and sends the code.
3. User submits the 6-digit code; server verifies it, marks `phoneVerified: true`
   on the stored user profile, and returns the updated public profile.
4. The UI shows cooldown timers, remaining attempts, and never stores the code or
   phone-verification state in `localStorage`.
