# Android SMS Ingestion & Marketplace Permission Policy

> **Phase 1 Status**: Only TypeScript contracts (`NativeSmsBridge`, `WebUnsupportedSmsBridge`) and uncompiled Kotlin contract interfaces (`apps/mobile/android/app/src/main/java/com/bankmanager/...`) exist. Real native Kotlin SMS ingestion has **NOT** been implemented, compiled, or tested on an Android device yet.

## Required Native Architecture (Phase 2)

```text
apps/mobile/android/app/src/main/java/com/bankmanager/
  sms/
    SmsReceiver.kt           # BroadcastReceiver: minimal capture only; hands off immediately
    SmsInboxReader.kt        # Reads historical SMS strictly after explicit user consent
    SmsIngestionService.kt   # Idempotent local persistence & queue scheduling
  database/
    DatabaseManager.kt       # SQLCipher encrypted SQLite initialization & migrations
    DatabaseKeyManager.kt    # Random DB key wrapped via Android Keystore
  security/
    AndroidKeyStoreManager.kt
  workers/
    SmsProcessingWorker.kt   # WorkManager background execution independent of WebView
  plugins/
    BankManagerPlugin.kt     # Capacitor bridge exposing NativeSmsBridge to TypeScript
```

### Reliability & Background Rules
- `BroadcastReceiver` MUST NOT perform heavy parsing or lengthy DB transactions inline; it persists minimal encrypted envelopes promptly and schedules `WorkManager`.
- SMS collection MUST NOT depend on an active WebView or React component.
- Failed parsing MUST preserve the original `RawSmsMessage` record for retry or manual review.
- `contentHash` prevents duplicate ingestion; reference-number-first deduplication prevents duplicate transactions.

## Iranian App Store & Android 14/15 Policy Assessment

Approval for `READ_SMS` and `RECEIVE_SMS` is **NOT automatic**:

1. **Cafe Bazaar & Myket (Iranian Marketplaces)**
   - Both stores strictly review sensitive SMS permissions against core-functionality and anti-spyware rules.
   - Apps **must** display an explicit, transparent pre-permission disclosure screen explaining *why* SMS access is needed and confirming that messages stay strictly on-device.
   - Apps must restrict parsing to transactional bank SMS and avoid harvesting personal conversations or uploading message content.
   - Review teams commonly require a compliance demo video showing the disclosure screen, runtime permission flow, and local-only usage, plus an accessible Privacy Policy URL.
   - Alternative non-SMS mechanisms (e.g., OTP retriever APIs) must be used for phone login verification rather than reusing `READ_SMS`.

2. **Google Play (for reference)**
   - Restricts `READ_SMS` / `RECEIVE_SMS` to default SMS/Phone/Assistant handlers or narrowly approved exceptions via the Permissions Declaration Form. Rejection risk is high for non-default handlers.

3. **Android 14 & Android 15+ Hard-Restricted Permissions (Sideloaded APKs)**
   - On Android 15+, APKs installed outside official app stores (direct APK download / web sideloading) treat `RECEIVE_SMS` and `SEND_SMS` as **hard-restricted**.
   - The standard runtime dialog stays locked until the user manually enables **App Info → ⋮ → Allow restricted settings**.
   - `NativeSmsPermissionStatus.requiresRestrictedSettingsUnlock` models this UX state so Phase 7 UI can guide users transparently if sideloaded.

## Current Environment Limitation

This cloud sandbox container lacks `java`, `kotlinc`, `gradle`, `adb`, and `ANDROID_HOME`. Native implementation, Gradle compilation, and physical-device background testing must run on a developer workstation or CI runner with Android Studio / SDK installed.
