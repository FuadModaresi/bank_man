# Bank Manager — Feature & TODO List

Last updated: 2026-12-22

This document tracks what is implemented and the prioritized feature backlog for the
local-first, offline-first, privacy-by-design Bank Manager application.

Privacy invariants that apply to every item below:

- Financial data (transactions, amounts, balances, descriptions, PANs/IBANs, raw bank
  SMS, database files, unencrypted backups) stays on the device and **never** reaches
  the server.
- The server store accepts only identity, device metadata, and license metadata.
- `localStorage` is used only for optional UI preferences (`bm_ui_theme_id`,
  `bm_ui_color_mode`), never for financial records.
- Capabilities are reported honestly (e.g. web returns `UNSUPPORTED_PLATFORM` for
  native SMS ingestion instead of simulating it).

## Implemented

### Phase 1 — Project Foundation (Done)
- [x] Monorepo layout, strict TypeScript (`strict`, `noUncheckedIndexedAccess`,
      `exactOptionalPropertyTypes`), shared packages under `packages/*`.
- [x] Domain contracts, Zod validation schemas, integer IRR/IRT money rules.
- [x] `WebUnsupportedSmsBridge` honest capability reporting.
- [x] Documentation set under `docs/`.

### Phase 2 — Android SMS Proof of Concept (Source complete; needs Android SDK/device)
- [x] Kotlin `SmsReceiver`, `SmsInboxReader`, `SmsIngestionService`,
      `BankingSenderMatcher`, `AndroidKeyStoreManager`, SQLCipher `DatabaseManager`,
      `SmsProcessingWorker`, Capacitor plugin.
- [x] TypeScript `CapacitorAndroidSmsBridge` and JVM unit tests.
- [ ] Compile module with Android SDK/JDK and run on physical devices.

### Phase 3 — Financial Core (Done)
- [x] `BankAccountService`, `CategoryService`, `TransactionService`,
      `RecurringTransactionService`, monthly/category/account reporting.
- [x] Reference-first duplicate detection, soft-delete SMS suppression, paired
      internal transfers, audit trails.
- [x] Injected `Clock` / `IdGenerator` ports and unit tests.

### Phase 4 — Local Database & Security (Done; Android SQLCipher compile pending)
- [x] Dexie/IndexedDB adapter for all tables with transactional audit writes.
- [x] Web Crypto AES-256-GCM field encryption (`extractable: false`).
- [x] Android SQLCipher v2 migrations and `PRAGMA quick_check`.
- [x] Integration tests with `fake-indexeddb`.

### Phase 5 — Parser Engine (Done; production bank templates pending samples)
- [x] Modular extractors (amount/IRR-IRT, balance, reference, masked PAN hint, type
      priority), algorithmic Jalali→Gregorian conversion, confidence rubric.
- [x] Crash-safe `executeParserAndRecordRun` pipeline and synthetic template tests.
- [ ] Add real bank parser templates from anonymized user-supplied samples.

### Phase 6 — Backup & Restore (Done)
- [x] Argon2id (`hash-wasm`) + AES-256-GCM `.bmbackup` v1.0.0 with AAD-authenticated
      header, validation, atomic `REPLACE` and tombstone-preserving `MERGE`.

### Phase 7 — User Interface (Done)
- [x] Persian RTL dashboard, transactions CRUD + transfers + filters + audit history,
      banks/accounts, categories, recurring transactions, SMS management view.
- [x] Backup/restore UI, settings connected to local repositories.

### Phase 8 — Authentication & Licensing (Done)
- [x] Express identity server: scrypt passwords, HMAC-SHA256 bearer sessions, device
      registration, forbidden-financial-field rejection, Ed25519 license signing.
- [x] Offline Ed25519 license verification cached in IndexedDB; expiry never deletes
      or blocks read access to local financial data.

### Phase 9 — Testing & Release (Done; Playwright/device runs pending workstation)
- [x] Integrity/tombstone-preserving restore tests, expired-license read-access tests,
      offline E2E suite, API hardening (rate limiter, timing-balanced login, JSON errors,
      CORP header), Android release signing configuration, store release guide.

### Phase 10 — SMS Gateway & Mobile PWA Offline (Done)
- [x] Provider-agnostic outbound SMS gateway for phone-ownership OTP verification
      (`console`, Kavenegar, SMS.ir, Mellipayamak, Twilio) with env configuration.
- [x] `/api/auth/phone/request-otp`, `/api/auth/phone/verify-otp`,
      `/api/sms-gateway/status`; hashed single-use OTPs, TTL, resend cooldown,
      attempt limit, constant-time comparison, auth rate limiting, privacy guard.
- [x] Persian RTL phone verification card in `AuthLicenseView` with cooldown and
      remaining-attempt feedback.
- [x] PWA production Workbox precache of app shell + `offline.html`, network-only
      `/api/`, font/static runtime caching, navigation fallback.
- [x] Dev service worker precaches shell and crawls the Vite module graph so true
      offline reload works in `npm run dev` and Playwright.
- [x] Offline fallback page (`public/offline.html`), enhanced manifest with shortcuts,
      iOS/Android meta tags, update banner, service-worker status panel in Settings,
      persistent storage request + quota display.
- [x] Unit/API tests (`server/tests/sms-gateway.test.ts`) and offline-reload E2E case.

## Prioritized Backlog

### P0 — Release Readiness
- [ ] Run `npx playwright install chromium && npx playwright test` on a workstation
      (existing offline suite + new SW offline reload + SMS/auth UI).
- [ ] Compile Android module with JDK/Android SDK; run physical-device SMS and
      backup/restore tests; verify release signing.
- [ ] Set production env: `SESSION_SECRET`, `SMS_OTP_HASH_SECRET`,
      `LICENSE_ED25519_PRIVATE_KEY_PEM`, real `SMS_GATEWAY_*` credentials, HTTPS.
- [ ] Run dependency audit in the actual package manager workflow and record results.
- [ ] Decide final subscription pricing/limits for Free/Pro/Business tiers.

### P1 — Core Finance Features
- [ ] Budgeting per category/month with alerts and rollover; keep all computations local.
- [ ] Savings goals and installment/loan tracking (simple and declining-balance schedules).
- [ ] Recurring transaction auto-materialization with user confirmation and audit trail.
- [ ] Scheduled/reminder notifications for bills and recurring items (local only).
- [ ] Import/export CSV for transactions (encrypted or user-managed local file only).
- [ ] Multi-currency support with explicit user-entered rates (manual, offline).

### P1 — SMS & Parser Expansion
- [ ] Add verified parser templates for major Iranian banks using anonymized samples.
- [ ] Review queue UI for low-confidence / unmatched incoming SMS.
- [ ] Sender-number registry management and user corrections that feed parser hints.
- [ ] Android: verify `SmsReceiver` filtering on dual-SIM and battery-optimization
      edge cases.

### P1 — PWA / Mobile Polish
- [ ] Background Sync for optional future non-financial tasks (never upload finance data).
- [ ] Periodic SW update checks and version display in Settings.
- [ ] Share Target / file handler for `.bmbackup` files on supported mobile browsers.
- [ ] Biometric/PIN app lock (WebAuthn where available; never stores financial data
      in localStorage).
- [ ] Tablet/landscape layout refinements and Persian number input consistency audit.

### P2 — Identity, Licensing & SMS Gateway
- [ ] Email verification alongside phone verification.
- [ ] Admin/audit view for license issuance and device revocation.
- [ ] Gateway delivery-receipt polling and masked delivery logs.
- [ ] Persist `OtpService` rate-limit/cooldown state in a shared store (Redis) when
      running multiple server instances.
- [ ] Password reset via email/OTP with the same privacy constraints.

### P2 — Security Hardening
- [ ] CSP reporting-only rollout, then strict CSP for production static app.
- [ ] Automated backup encryption test matrix across browsers/devices.
- [ ] Threat model review for server identity endpoints; document key rotation for
      Ed25519 signing key.
- [ ] Supply-chain pinning / SBOM generation for releases.

### P2 — Reporting & Insights (Local-only)
- [ ] Monthly trend charts, category pie/bar charts, cash-flow forecast based on
      recurring transactions.
- [ ] Statement export to PDF/image rendered entirely client-side.
- [ ] Tagging and saved filters for transactions.

### P3 — Developer Experience & Docs
- [ ] Add lint/format tooling (ESLint + Prettier) and CI workflow.
- [ ] Add API OpenAPI description generated from Zod schemas.
- [ ] Expand Persian user guide and onboarding tour.
- [ ] Add performance budgets and bundle-size tracking for PWA assets.

## Known Limitations
- Web build cannot read banking SMS; only Android native bridge can (pending SDK build).
- Production SMS gateway requires a real provider account; default production provider
  is `disabled` until credentials are configured.
- `apps/web` (Next.js) and `apps/mobile` (Next.js static export) are separate scaffolds;
  the running demo/PWA is the root Vite app per README runtime notes.
