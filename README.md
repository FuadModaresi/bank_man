# Bank Manager

Local-First, Offline-First, Privacy-by-Design personal finance application structured as a pnpm/Turborepo monorepo with independent Web (`apps/web`) and Android/Capacitor (`apps/mobile`) applications plus shared TypeScript packages (`packages/*`).

## Current Status: Phases 1–10 Implemented

The core financial engine, encrypted local database, parser pipeline, encrypted
`.bmbackup` restore, Persian RTL UI, identity/licensing server, Android SMS source
module, SMS OTP phone-verification gateway, and mobile PWA offline support are
implemented. See [docs/ROADMAP.md](docs/ROADMAP.md) for phase status and
[TODO.md](TODO.md) for the prioritized feature backlog.

> **Important**: No fake financial data or simulated Android SMS ingestion exists in
> the product. The Android native module still requires an Android SDK/JDK workstation
> for compilation and physical-device testing, and the SMS gateway falls back to the
> development `console` provider until real provider credentials are configured.

## PWA Offline Support (Mobile)

The root Vite app is installable as a PWA and boots offline after one online load:

- Production Workbox service worker precaches the full app shell plus
  `public/offline.html`, serves navigations from cache when offline, and never caches
  `/api/*`.
- Development service worker (`server/dev-service-worker.ts`, served at `/sw.js`)
  precaches the shell and Vite module graph so offline reload works under `npm run dev`
  and the Playwright offline E2E suite.
- Settings shows real service-worker/offline-cache status, storage quota usage, a
  persistent-storage request button, and a manual update check; an in-app banner
  appears when a new version is ready.
- Financial data remains in encrypted local IndexedDB; `localStorage` holds only UI
  preferences (`bm_ui_theme_id`, `bm_ui_color_mode`).

## Phone Verification via SMS Gateway

The identity server exposes `POST /api/auth/phone/request-otp`,
`POST /api/auth/phone/verify-otp`, and `GET /api/sms-gateway/status` for provider-agnostic
OTP verification (Kavenegar, SMS.ir, Mellipayamak, Twilio, or the dev console provider).
Only identity metadata is stored; OTP codes are kept in memory as HMAC hashes with TTL,
resend cooldown, and attempt limits. No banking SMS, amounts, balances, or descriptions
can pass through this gateway. See [docs/SMS-GATEWAY.md](docs/SMS-GATEWAY.md).

## Monorepo Layout

```text
bank-manager/
├── apps/
│   ├── web/              # Next.js App Router (full-stack, Vercel deployment target)
│   └── mobile/           # Next.js static export (`output: 'export'`) + Capacitor + Android Kotlin contracts
├── packages/
│   ├── types/            # Domain entities, integer IRR/IRT contracts, repository & SMS bridge interfaces
│   ├── validation/       # Zod runtime validation schemas
│   ├── core/             # IRR/IRT normalization, accounting invariants, WebUnsupportedSmsBridge
│   ├── parser/           # Strategy-based parser architecture & digit/sender normalization
│   ├── database/         # Storage adapter contract & migration spec (Dexie / SQLCipher in Phase 4)
│   ├── backup/           # Versioned `.bmbackup` format specification
│   ├── security/         # PAN redaction helper, forbidden server-field list, crypto contracts
│   ├── ui/               # Presentation-layer Persian calendar & integer money formatting
│   └── config/           # Shared locale/currency/repository constants
├── docs/                 # Architecture, data model, security, encryption, backup, SMS & roadmap docs
├── infrastructure/       # Deployment & server privacy boundary notes
├── pnpm-workspace.yaml
├── turbo.json
├── tsconfig.base.json
└── vitest.config.ts
```

## Runtime Note (Cloud Preview Container)

The interactive preview container hosts a lightweight **Vite + React Phase 1 Architecture Console** (`src/App.tsx`) on port 3000 to verify the workspace packages (`@bank-manager/*`) and display the live `WebUnsupportedSmsBridge` capability probe without altering the container's runtime requirements.

Tools **not** installed in this sandbox container: `pnpm`, `turbo`, `java`, `kotlinc`, `gradle`, `adb`, `ANDROID_HOME`. Native Next.js builds (`apps/web`, `apps/mobile`) and Android native compilation must be executed in a workstation or CI environment equipped with pnpm and Android SDK/JDK.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Data Model](docs/DATA-MODEL.md)
- [Security](docs/SECURITY.md)
- [Encryption](docs/ENCRYPTION.md)
- [Backup & Restore](docs/BACKUP-RESTORE.md)
- [SMS Ingestion & Store Policy](docs/SMS-INGESTION.md)
- [SMS Gateway & Phone Verification](docs/SMS-GATEWAY.md)
- [Roadmap](docs/ROADMAP.md)
- [Feature & TODO List](TODO.md)
