# Phase 8 — Authentication & Offline Ed25519 Licensing

## Privacy Boundary (Server Never Sees Financial Data)

The Express backend (`server.ts`, `/server/api-router.ts`) is strictly limited to:

- Minimal user account identity (`id`, `email`, optional `displayName`/`phoneNumber`, verification flags, salted `scrypt` password hash).
- Registered device metadata (`deviceLabel`, `platform`, random non-PII `deviceFingerprint`, timestamps, `revokedAt`).
- Issued Ed25519-signed license metadata and envelopes.

Every `/api/*` request enforces:
- A `32kb` JSON body cap.
- Strict Zod validation (`.strict()` rejects unknown fields).
- A recursive `findForbiddenFinancialField()` defense-in-depth scan blocking keys such as `rawSms`, `smsBody`, `transactions`, `amount`, `balance`, `cardNumber`, `pan`, `iban`, `description`, or `backup`.
- Security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, `X-Robots-Tag: noindex`).
- Sliding-window rate limiting on `/api/auth/register` and `/api/auth/login`.

## Cryptography & Token Handling

- **Passwords**: Server-side `crypto.scrypt` (`N=16384, r=8, p=1`, 16-byte random salt per user, 64-byte derived key) verified with `crypto.timingSafeEqual`.
- **Sessions**: Stateless HMAC-SHA256 bearer tokens (`Authorization: Bearer <token>`) signed with `process.env.SESSION_SECRET` (or an ephemeral in-memory `crypto.randomBytes(32)` fallback when unset). The web client keeps session tokens strictly in **React memory** — never in `localStorage` or `sessionStorage`.
- **Ed25519 License Signing**: Private signing key stays exclusively in server memory (`process.env.LICENSE_ED25519_PRIVATE_KEY_PEM` or ephemeral in-memory keypair in local dev flagged `ephemeralDevKey: true`). Only the public SPKI verification key is exposed via `GET /api/licenses/public-key`.
- **Offline Verification**: `WebCryptoEd25519LicenseVerifier` (`@bank-manager/security`) verifies the cached license envelope strictly offline using Web Crypto `Ed25519` and checks `keyId` binding. The signed envelope and pinned public key are stored in **Dexie IndexedDB v2** (`licenseRecords`), never `localStorage`.

## Read-Access Preservation Guarantee

When a validly signed license expires, `verify()` returns `EXPIRED_READ_ACCESS_PRESERVED`, and `evaluateLicenseAccess()` keeps:
- `canReadLocalData: true`
- `canExportBackup: true`

Local financial records are never deleted or locked due to subscription expiry.

## Production Deployment Notes

1. Provide a persistent PKCS#8 Ed25519 private key via `LICENSE_ED25519_PRIVATE_KEY_PEM` and a stable `LICENSE_KEY_ID`.
2. Provide a persistent `SESSION_SECRET` (32+ bytes) in server secrets.
3. In `NODE_ENV=production`, `POST /api/licenses/issue` rejects self-issuance of `PRO`/`BUSINESS` tiers with HTTP `402` unless backed by verified billing/admin entitlement.
4. No subscription prices are invented anywhere in code or UI.
