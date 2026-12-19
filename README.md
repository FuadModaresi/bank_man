# Bank Manager

Local-First, Offline-First, Privacy-by-Design personal finance application structured as a pnpm/Turborepo monorepo with independent Web (`apps/web`) and Android/Capacitor (`apps/mobile`) applications plus shared TypeScript packages (`packages/*`).

## Current Status: Phase 1 — Project Foundation

Phase 1 establishes the monorepo structure, strict TypeScript configuration, domain contracts, explicit web `NativeSmsBridge`, validation schemas, pure integer accounting rules, synthetic-only parser normalization foundation, and architecture documentation.

> **Important**: No financial dashboard, fake database, fake transactions, or simulated Android SMS ingestion exists in Phase 1. Phase 2 (Android native SMS PoC) requires explicit user review and approval plus an Android SDK/JDK workstation.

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
- [Roadmap](docs/ROADMAP.md)
