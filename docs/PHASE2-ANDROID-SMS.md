# Phase 2 — Android Native SMS Proof of Concept

> **Verification Status**: All Kotlin, Gradle, Manifest, XML, and Capacitor bridge files are implemented as structured native source code, **not compiled or tested on a real Android device**, because this cloud sandbox lacks `java` (JDK 17+), `kotlinc`, `gradle`, `adb`, and `ANDROID_HOME`.

## Implemented Native Components (`apps/mobile/android/`)

| Component | File | Purpose |
| --- | --- | --- |
| Receiver | `sms/SmsReceiver.kt` | `BroadcastReceiver` with `BROADCAST_SMS` guard, multipart PDU reassembly, `goAsync()` handoff, zero inline parsing, zero logging. |
| Inbox Reader | `sms/SmsInboxReader.kt` | Minimal-projection `ContentResolver` reader with explicit `READ_SMS` check, cursor filter, pagination limit, and optional sender allow-list. |
| Ingestion Service | `sms/SmsIngestionService.kt` | SHA-256 minute-bucket `contentHash` deduplication into SQLCipher queue + `WorkManager` scheduling. |
| Sender Matcher | `sms/BankingSenderMatcher.kt` | Persian/Arabic/Latin digit and `+98` normalization matching `@bank-manager/parser`. |
| Keystore Manager | `security/AndroidKeyStoreManager.kt` | Hardware-backed AES-256-GCM master key (StrongBox preferred when available) wrapping the DB key. |
| DB Key Manager | `database/DatabaseKeyManager.kt` | Generates random 256-bit SQLCipher key; stores only Keystore-wrapped blob in `noBackupFilesDir`. |
| DB Queue Manager | `database/DatabaseManager.kt` | SQLCipher-encrypted SQLite v1 queue (`raw_sms_queue`, unique `content_hash` index, metadata table) zeroizing key bytes after open. |
| Background Worker | `workers/SmsProcessingWorker.kt` | `CoroutineWorker` draining queued messages independently of WebView with exponential backoff and zero silent message loss. |
| Capacitor Bridge | `plugins/BankManagerPlugin.kt` | Exposes `NativeSmsBridge` contract to TypeScript + detects Android 14/15+ sideloaded restricted settings. |
| Entry Point | `app/MainActivity.kt` | Registers `BankManagerPlugin` inside Capacitor `BridgeActivity`. |
| TS Adapter | `apps/mobile/src/sms/capacitor-sms-bridge.ts` | Calls `BankManagerSms` plugin on native Android only; falls back cleanly to `WebUnsupportedSmsBridge`. |

## Privacy & Hardening Rules Applied
- `android:allowBackup="false"`, `backup_rules.xml`, and `data_extraction_rules.xml` exclude databases, files, and preferences from OS cloud backup and device transfer.
- `android:usesCleartextTraffic="false"` blocks plain HTTP.
- `SmsReceiver` requires `android.permission.BROADCAST_SMS` so untrusted apps cannot inject spoofed SMS intents.
- No SMS body, sender, amount, balance, card number, or database key is ever logged or written to `SharedPreferences`.

## Iranian Store Compliance Checklist (Cafe Bazaar & Myket)
1. **Pre-Permission Rationale Screen (Required)**: Display Persian explanation (`sms_disclosure_title` / `sms_disclosure_body`) clearly stating local-only processing before invoking the system `RECEIVE_SMS`/`READ_SMS` dialog.
2. **Scope Limitation**: Emphasize banking SMS ingestion only; never collect personal conversations or transmit SMS data off-device.
3. **Review Demo Video**: Record a short walkthrough showing the disclosure dialog, permission grant/deny handling, local queue inspection, and Privacy Policy link.
4. **Android 14/15+ Sideloaded APKs**: Direct APK installs trigger hard-restricted permissions. `BankManagerPlugin.isLikelySideloadedOnAndroid14Plus()` detects non-store installers (outside Play, Cafe Bazaar `com.farsitel.bazaar`, Myket `ir.mservices.market`) and surfaces `RESTRICTED_SETTING_REQUIRED` so UI can instruct users to unlock **App Info → ⋮ → Allow restricted settings**.

## Workstation Build & Real-Device Test Procedure
Run on a workstation with **JDK 17+**, **Android Studio / SDK 35**, and **pnpm**:

```bash
# 1. Install workspace dependencies & build mobile static export
pnpm install
pnpm --filter @bank-manager/mobile build:static

# 2. Sync Capacitor Android project
pnpm --filter @bank-manager/mobile cap:sync

# 3. Run Kotlin unit tests & assemble debug APK
cd apps/mobile/android
./gradlew testDebugUnitTest assembleDebug

# 4. Install on physical Android device
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

### Mandatory Physical-Device Test Matrix (Before Phase 5/Release)
- [ ] Incoming SMS while app is **foreground** (persists once, appears in queue as `NEEDS_REVIEW`).
- [ ] Incoming SMS while app is **killed / swiped away** (captured by `SmsReceiver`, processed by `WorkManager`).
- [ ] Incoming SMS during **Doze / battery saver** mode (Xiaomi/Samsung/Huawei OEM restrictions verified).
- [ ] **Multipart (long) Persian SMS** reassembled cleanly into one envelope.
- [ ] **Dual-SIM** device receiving banking SMS on SIM 1 and SIM 2.
- [ ] **Historical inbox import** after explicit consent (paginated, duplicate-safe against live receiver).
- [ ] **Permission denied / revoked / permanently denied** handling without crashing.
- [ ] **Android 14/15 sideloaded APK** displaying `RESTRICTED_SETTING_REQUIRED` guidance.
- [ ] **Encrypted DB check**: verify `bank_manager_local.db` is unreadable as plaintext SQLite and `bm_db_key.wrapped` contains no plaintext key.
