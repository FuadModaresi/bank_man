import type {
  LicenseEntitlements,
  LicenseEvaluation,
  LicenseVerificationResult,
  SubscriptionTier,
} from '@bank-manager/types';

/**
 * Canonical feature entitlements per subscription tier.
 * Pricing is intentionally omitted here — never hardcode invented prices.
 */
export const TIER_ENTITLEMENTS: Readonly<Record<SubscriptionTier, LicenseEntitlements>> = {
  FREE: {
    maxBanks: 1,
    maxMobileDevices: 1,
    advancedReports: false,
    businessFeatures: false,
  },
  PRO: {
    maxBanks: null,
    maxMobileDevices: 3,
    advancedReports: true,
    businessFeatures: false,
  },
  BUSINESS: {
    maxBanks: null,
    maxMobileDevices: 10,
    advancedReports: true,
    businessFeatures: true,
  },
};

/**
 * Evaluates effective entitlements from an offline Ed25519 verification result.
 *
 * Non-negotiable privacy & ownership rule:
 *   Regardless of license validity or expiration, users ALWAYS retain full read
 *   and backup-export access to their local financial records.
 */
export function evaluateLicenseAccess(result: LicenseVerificationResult): LicenseEvaluation {
  if (result.status === 'ACTIVE' && result.payload !== undefined) {
    return {
      status: 'ACTIVE',
      effectiveTier: result.payload.tier,
      entitlements: result.payload.entitlements,
      canReadLocalData: true,
      canExportBackup: true,
      payload: result.payload,
    };
  }

  return {
    status: result.status,
    effectiveTier: 'FREE',
    entitlements: TIER_ENTITLEMENTS.FREE,
    canReadLocalData: true,
    canExportBackup: true,
    ...(result.payload !== undefined ? { payload: result.payload } : {}),
  };
}
