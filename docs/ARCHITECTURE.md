# Architecture

## Core Principles

1. **Local-First & Offline-First**: Core financial features execute on-device without internet access.
2. **Privacy-by-Design**: Raw banking SMS messages, transaction amounts, descriptions, balances, full PANs, local database files, and unencrypted backups must NEVER be sent to any server.
3. **Strict Separation of Concerns**: Shared domain contracts and pure financial logic live in `packages/*`; persistence and native platform bindings stay behind explicit adapter interfaces.
4. **Independent Applications**:
   - `apps/web`: Next.js App Router full-stack target (Vercel). Uses IndexedDB/Dexie + Web Crypto API (Phase 4). No static export.
   - `apps/mobile`: Next.js with `output: 'export'` exclusively so Capacitor packages static assets (`out/`) inside Android WebView. Uses SQLite/SQLCipher + Android Keystore + native Kotlin SMS ingestion (Phases 2 & 4).

## Server Privacy Boundary

| Permitted on Server | Strictly Forbidden on Server |
| --- | --- |
| User identity & verified phone/email | Raw banking SMS messages |
| Subscription tier & license metadata | Transaction amounts & descriptions |
| Ed25519-signed license issuance | Account balances & full card numbers (PAN) |
| Device registration metadata | Local database files & unencrypted backups |
| Administrative requests & entitlements | Financial telemetry or analytics |

## Phase 1 Dependency Graph

```text
@bank-manager/types  (leaf contracts, zero runtime deps)
  ├── @bank-manager/validation (zod)
  ├── @bank-manager/core (integer money, accounting, WebUnsupportedSmsBridge)
  ├── @bank-manager/parser (normalization, strategy engine, matching)
  ├── @bank-manager/database (adapter contract & migration specs)
  ├── @bank-manager/backup (.bmbackup header/payload format)
  ├── @bank-manager/security (PAN redaction, crypto/license contracts)
  └── @bank-manager/ui (presentation-layer Jalali & integer formatters)
@bank-manager/config (constants)
```

## Architectural Decisions Requiring Approval

1. **Workspace execution inside cloud sandbox**: Root `package.json` preserves the AI Studio Vite runner while `pnpm-workspace.yaml` and `turbo.json` configure the target monorepo for local/CI pnpm execution.
2. **Canonical monetary base unit**: Internal storage normalizes monetary values to integer **IRR** (`1 IRT = 10 IRR`), while preserving `originalAmount` and `originalCurrency`.
3. **TypeScript version alignment**: The cloud container ships TypeScript `7.0.2`, while `apps/web` and `apps/mobile` declare TypeScript `^5.8.0` for broad Next.js 15 / Capacitor compatibility. Confirm preferred pinned version before Phase 2.
4. **Offline Ed25519 licensing**: Server signs license envelopes with a private Ed25519 key; clients verify offline with a pinned public key. Expiration preserves read access to all local financial records.
