# Phase 9 — Testing, Security Audit & Release Readiness

## 1. Automated Verification Commands

Run on any Node.js 22+ workstation or CI runner:

```bash
# Strict TypeScript check across all 9 shared packages
for pkg in types validation core parser database backup security ui config; do
  npx tsc --noEmit -p "packages/$pkg/tsconfig.json" || exit 1
done

# Unit & integration tests (core, validation, parser, security, database, backup, server API)
npx vitest run

# Root web TypeScript lint & Vite production build
npm run lint
npm run build

# Offline-first E2E (requires Playwright Chromium binaries)
npx playwright install chromium
npx playwright test
```

> **Environment note**: This sandbox container does not include Playwright browser binaries or Android SDK/JDK/Gradle/adb tooling. All unit/integration tests and web production builds were verified directly; Playwright E2E and Android native compilation/device tests must be executed on your build workstation or CI runner.

## 2. Real-Device Android SMS Reliability Matrix

Before public release on Cafe Bazaar or Myket, execute every row below on physical Android devices and record Pass/Fail:

| Scenario | Minimum Device Coverage | Expected Outcome |
| --- | --- | --- |
| Live incoming bank SMS (app open, background, force-stopped) | Xiaomi (MIUI/HyperOS), Samsung (One UI), Pixel/AOSP | `SmsReceiver` enqueues message into SQLCipher queue immediately; `SmsProcessingWorker` parses after app relaunch without losing SMS. |
| Doze mode / battery optimization / OEM autostart restrictions | Xiaomi, Samsung, Huawei | In-app guidance explains disabling battery optimization; no dropped SMS once background work resumes. |
| Dual-SIM banking SMS | Dual-SIM Android 12–15 | Deduplication uses `contentHash` + reference-first matching; no duplicate transaction created. |
| Android 14/15+ sideloaded APK restricted settings | Android 14+ sideloaded release APK | `BankManagerPlugin.isLikelySideloadedOnAndroid14Plus()` guides user to **App Info → ⋮ → Allow restricted settings**. |
| Corrupted / malformed bank SMS | Unit & real-device replay | Recorded as `FAILED` or `NEEDS_REVIEW` without crashing worker or halting subsequent SMS messages. |
| Soft-deleted SMS transaction replay | Reprocess historical inbox | Deleted transaction tombstone suppresses re-creation (`DELETED_SMS_SUPPRESSED`). |
| Reboot persistence | Restart phone with `PENDING` queue rows | Pending SQLCipher queue rows remain intact and process cleanly after boot. |

## 3. Cafe Bazaar & Myket Release Packaging Checklist

- **Signing credentials** (never commit keystores or passwords):
  Set the following environment variables on your release build machine / CI:
  - `RELEASE_STORE_FILE` (absolute path to `.jks` / `.keystore`)
  - `RELEASE_STORE_PASSWORD`
  - `RELEASE_KEY_ALIAS`
  - `RELEASE_KEY_PASSWORD`
- **Gradle release command** (from `apps/mobile/android` after `npx cap sync android`):
  ```bash
  ./gradlew clean testDebugUnitTest assembleRelease
  ```
- **Store review requirements**:
  1. Display a prominent, plain-Persian **pre-permission disclosure screen** before requesting `RECEIVE_SMS` / `READ_SMS` explaining banking-only local processing and zero server upload.
  2. Host a public **Privacy Policy URL** explicitly confirming zero off-device transmission of SMS contents, balances, descriptions, or card numbers.
  3. Record a short review demo video showing first launch → disclosure → permission grant → local parsing (using synthetic/anonymized test SMS) → backup export.
  4. Verify `android:allowBackup="false"` and `android:usesCleartextTraffic="false"` remain enabled in `AndroidManifest.xml`.
  5. Verify real anonymized Iranian bank SMS samples are supplied, reviewed, and covered by unit tests before registering parsers in `getRegisteredBankParsers()`.

## 4. Production Backend Readiness (When Enabling Accounts/Licensing)

The app runs fully offline with zero licenses and no `AUTH_STORE_PATH` configured. When you are ready to deploy accounts and paid licensing:

1. Configure `LICENSE_ED25519_PRIVATE_KEY_PEM` (PKCS#8 Ed25519 PEM) and a stable `LICENSE_KEY_ID`.
2. Configure a strong random `SESSION_SECRET` (32+ bytes).
3. Replace the dev file store (`server/auth-store.ts`) with your production minimal identity database (storing **only** identity, device metadata, and license metadata — never financial data).
4. Set `NODE_ENV=production` so unpaid self-issuance of `PRO`/`BUSINESS` tiers returns HTTP `402`.
5. Keep `ALLOW_DEV_TIER_ISSUANCE=false` in staging/production.
