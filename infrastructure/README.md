# Infrastructure & Deployment Boundaries

## `apps/web` (Vercel)
- Full-stack Next.js deployment.
- **Strictly Forbidden on Server**: raw SMS messages, transaction descriptions, transaction amounts, balances, full card numbers, local DB files, unencrypted backups.
- **Permitted Server Scope**: identity, verified phone/email, subscription metadata, signed license issuance (Ed25519 private key in server secrets only), device registration metadata, administrative requests, feature entitlements.

## `apps/mobile` (Android / Capacitor)
- Next.js `output: 'export'` bundled into `out/` and packaged with Capacitor.
- Requires local/CI Android toolchain: JDK 17+, Android SDK, Gradle, Kotlin, and physical Android device testing before release.
- Target marketplaces require dedicated permission compliance review (see `docs/SMS-INGESTION.md`).
