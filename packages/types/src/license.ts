import type { IsoTimestamp } from './entities';

export type SubscriptionTier = 'FREE' | 'PRO' | 'BUSINESS';

export interface LicenseEntitlements {
  readonly maxBanks: number | null;
  readonly maxMobileDevices: number;
  readonly advancedReports: boolean;
  readonly businessFeatures: boolean;
}

/**
 * Signed license payload verified client-side using a pinned public key.
 * Private signing keys NEVER leave the server.
 * Expiration MUST NEVER delete or lock access to local financial records.
 */
export interface SignedLicensePayload {
  readonly licenseId: string;
  readonly accountId: string;
  readonly tier: SubscriptionTier;
  readonly entitlements: LicenseEntitlements;
  readonly issuedAt: IsoTimestamp;
  readonly expiresAt: IsoTimestamp;
  readonly signatureAlgorithm: 'Ed25519';
  readonly keyId: string;
}

export interface SignedLicenseEnvelope {
  readonly payloadJson: string;
  readonly signatureBase64: string;
}

export interface LicenseVerificationResult {
  readonly valid: boolean;
  readonly status: 'ACTIVE' | 'EXPIRED_READ_ACCESS_PRESERVED' | 'INVALID_SIGNATURE' | 'UNCONFIGURED';
  readonly payload?: SignedLicensePayload;
  readonly reason?: string;
}

/**
 * Minimal server-side user identity profile.
 * NEVER contains financial records, SMS bodies, balances, or card numbers.
 */
export interface UserAccountProfile {
  readonly id: string;
  readonly email: string;
  readonly phoneNumber?: string;
  readonly displayName?: string;
  readonly emailVerified: boolean;
  readonly phoneVerified: boolean;
  readonly createdAt: IsoTimestamp;
  readonly updatedAt: IsoTimestamp;
}

export type RegisteredDevicePlatform = 'WEB' | 'ANDROID';

export interface RegisteredDevice {
  readonly id: string;
  readonly accountId: string;
  readonly deviceLabel: string;
  readonly platform: RegisteredDevicePlatform;
  readonly deviceFingerprint: string;
  readonly lastSeenAt: IsoTimestamp;
  readonly createdAt: IsoTimestamp;
  readonly revokedAt?: IsoTimestamp;
}

export interface PinnedLicensePublicKey {
  readonly keyId: string;
  readonly algorithm: 'Ed25519';
  readonly publicKeySpkiBase64: string;
  readonly ephemeralDevKey: boolean;
}

export interface StoredLicenseRecord {
  readonly id: 'current-license-v1';
  readonly envelope: SignedLicenseEnvelope;
  readonly pinnedPublicKey: PinnedLicensePublicKey;
  readonly cachedAt: IsoTimestamp;
}

export interface AuthSessionResponse {
  readonly accessToken: string;
  readonly expiresAt: IsoTimestamp;
  readonly user: UserAccountProfile;
}

export interface LicenseEvaluation {
  readonly status: LicenseVerificationResult['status'];
  readonly effectiveTier: SubscriptionTier;
  readonly entitlements: LicenseEntitlements;
  /** Non-negotiable product rule: local financial data stays readable and exportable even after expiry. */
  readonly canReadLocalData: true;
  readonly canExportBackup: true;
  readonly payload?: SignedLicensePayload;
}
