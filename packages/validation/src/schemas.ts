import { z } from 'zod';

/**
 * Zod runtime validation schemas aligned with @bank-manager/types.
 * Enforces integer-only monetary values and ISO 8601 timestamps.
 */

export const uuidSchema = z.string().uuid();

export const isoTimestampSchema = z
  .string()
  .datetime({ offset: true })
  .or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/));

export const currencyCodeSchema = z.enum(['IRR', 'IRT']);

export const transactionTypeSchema = z.enum([
  'INCOME',
  'EXPENSE',
  'TRANSFER',
  'REFUND',
  'FEE',
]);

export const transactionSourceSchema = z.enum(['SMS', 'MANUAL', 'FILE']);

export const confidenceLevelSchema = z.enum(['HIGH', 'MEDIUM', 'LOW']);

export const safePositiveIntegerAmountSchema = z
  .number()
  .int('Monetary values must be integers; floating-point amounts are forbidden.')
  .positive('Transaction amount must be greater than zero.')
  .refine((val) => Number.isSafeInteger(val), 'Amount exceeds safe integer bounds.');

export const maskedIdentifierSchema = z.object({
  id: uuidSchema,
  kind: z.enum(['MASKED_CARD', 'MASKED_ACCOUNT', 'MASKED_IBAN']),
  maskedValue: z
    .string()
    .min(4)
    .max(40)
    .refine(
      (val) => !/^\d{16}$/.test(val.replace(/[\s-]/g, '')),
      'Unmasked 16-digit card numbers must never be stored.',
    ),
  last4: z.string().regex(/^\d{4}$/).optional(),
  label: z.string().max(60).optional(),
});

export const transactionSchema = z.object({
  id: uuidSchema,
  accountId: uuidSchema,
  type: transactionTypeSchema,
  amount: safePositiveIntegerAmountSchema,
  currency: currencyCodeSchema,
  normalizedAmountIrr: safePositiveIntegerAmountSchema.optional(),
  transactionAt: isoTimestampSchema,
  receivedAt: isoTimestampSchema.optional(),
  categoryId: uuidSchema.optional(),
  description: z.string().max(500).optional(),
  referenceNumber: z.string().max(120).optional(),
  deduplicationKey: z.string().max(128).optional(),
  source: transactionSourceSchema,
  sourceMessageId: uuidSchema.optional(),
  parserVersion: z.string().max(40).optional(),
  confidence: confidenceLevelSchema.optional(),
  transferGroupId: uuidSchema.optional(),
  smsObservedBalanceIrr: z
    .number()
    .int()
    .refine((val) => Number.isSafeInteger(val))
    .optional(),
  createdAt: isoTimestampSchema,
  updatedAt: isoTimestampSchema,
  deletedAt: isoTimestampSchema.optional(),
});

export const bankSchema = z.object({
  id: uuidSchema,
  nameFa: z.string().min(1).max(100),
  nameEn: z.string().min(1).max(100).optional(),
  code: z.string().min(1).max(32).optional(),
  smsSenders: z.array(z.string().min(1).max(40)).max(50),
  isActive: z.boolean(),
  createdAt: isoTimestampSchema,
  updatedAt: isoTimestampSchema,
});

export const accountTypeSchema = z.enum([
  'CHECKING',
  'SAVINGS',
  'DEPOSIT',
  'LOAN',
  'WALLET',
  'OTHER',
]);

export const accountSmsFormatProfileSchema = z.object({
  redactedTemplate: z
    .string()
    .max(1000)
    .refine(
      (val) => !/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/.test(val),
      'Unmasked 16-digit card numbers must never be stored in an SMS format template.',
    ),
  currencyHint: currencyCodeSchema,
  amountLabel: z.string().max(40).optional(),
  balanceLabel: z.string().max(40).optional(),
  referenceLabel: z.string().max(40).optional(),
  incomeKeywords: z.array(z.string().min(1).max(32)).max(12),
  expenseKeywords: z.array(z.string().min(1).max(32)).max(12),
  hasTimestamp: z.boolean(),
  hasMaskedIdentifier: z.boolean(),
  confidence: confidenceLevelSchema,
  isManuallyMapped: z.boolean(),
  updatedAt: isoTimestampSchema,
});

export const accountSchema = z.object({
  id: uuidSchema,
  bankId: uuidSchema,
  title: z.string().min(1).max(100),
  type: accountTypeSchema,
  currency: currencyCodeSchema,
  identifiers: z.array(maskedIdentifierSchema).max(20),
  lastSmsObservedBalanceIrr: z
    .number()
    .int()
    .refine((val) => Number.isSafeInteger(val))
    .optional(),
  lastSmsObservedAt: isoTimestampSchema.optional(),
  smsFormatProfile: accountSmsFormatProfileSchema.optional(),
  isDisabled: z.boolean(),
  createdAt: isoTimestampSchema,
  updatedAt: isoTimestampSchema,
  deletedAt: isoTimestampSchema.optional(),
});

export const categoryKindSchema = z.enum(['INCOME', 'EXPENSE', 'TRANSFER', 'FEE', 'REFUND']);

export const categorySchema = z.object({
  id: uuidSchema,
  nameFa: z.string().min(1).max(80),
  nameEn: z.string().min(1).max(80).optional(),
  kind: categoryKindSchema,
  parentId: uuidSchema.optional(),
  isSystem: z.boolean(),
  sortOrder: z.number().int().min(0),
  createdAt: isoTimestampSchema,
  updatedAt: isoTimestampSchema,
  deletedAt: isoTimestampSchema.optional(),
});

export const transactionAuditSchema = z.object({
  id: uuidSchema,
  transactionId: uuidSchema,
  action: z.enum(['CREATE', 'UPDATE', 'DELETE', 'RESTORE', 'REPROCESS']),
  actor: z.enum(['USER', 'PARSER', 'BACKUP_RESTORE', 'FILE_IMPORT']),
  changedFields: z.array(z.string()),
  previousStateJson: z.string().optional(),
  nextStateJson: z.string().optional(),
  reason: z.string().max(300).optional(),
  occurredAt: isoTimestampSchema,
});

export const appSettingsSchema = z.object({
  id: z.literal('singleton'),
  locale: z.enum(['fa-IR', 'en-US']),
  calendarSystem: z.enum(['PERSIAN', 'GREGORIAN']),
  displayCurrency: currencyCodeSchema,
  autoSmsParsingEnabled: z.boolean(),
  includeRawSmsInBackupByDefault: z.literal(false),
  lockTimeoutSeconds: z.number().int().min(0).max(3600),
  schemaVersion: z.number().int().min(1),
  updatedAt: isoTimestampSchema,
});

export const backupRestoreModeSchema = z.enum(['REPLACE', 'MERGE']);

export const backupHeaderSchema = z.object({
  format: z.literal('bmbackup'),
  formatVersion: z.literal('1.0.0'),
  createdAt: isoTimestampSchema,
  kdf: z.object({
    algorithm: z.literal('Argon2id'),
    memoryKiB: z.number().int().min(19456),
    iterations: z.number().int().min(2),
    parallelism: z.number().int().min(1),
    saltBase64: z.string().min(16),
  }),
  cipher: z.object({
    algorithm: z.literal('AES-256-GCM'),
    nonceBase64: z.string().min(12),
    tagLengthBits: z.literal(128),
  }),
  includesRawSms: z.boolean(),
});

// ---------------------------------------------------------------------------
// SMS Gateway — Phone OTP Verification (Phase 10)
// ---------------------------------------------------------------------------

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** Accepts Iranian local (09xxxxxxxxx) or E.164-style (+989xxxxxxxxx / +1415...) numbers. */
export const phoneNumberSchema = z
  .string()
  .trim()
  .transform((value) =>
    value
      .replace(/[۰-۹]/g, (ch) => String(PERSIAN_DIGITS.indexOf(ch)))
      .replace(/[٠-٩]/g, (ch) => String(ARABIC_INDIC_DIGITS.indexOf(ch))),
  )
  .pipe(z.string().regex(/^\+?[0-9]{10,15}$/, 'شماره تماس معتبر نیست.'));

export const otpCodeSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{6}$/, 'کد تأیید باید ۶ رقم باشد.');

export const requestPhoneOtpRequestSchema = z
  .object({
    /** Optional when the account already has a phone number saved. */
    phoneNumber: phoneNumberSchema.optional(),
  })
  .strict();

export const verifyPhoneOtpRequestSchema = z
  .object({
    code: otpCodeSchema,
  })
  .strict();

// Phase 8 — Minimal Auth, Device Registration & Ed25519 License Schemas

export const subscriptionTierSchema = z.enum(['FREE', 'PRO', 'BUSINESS']);

export const licenseEntitlementsSchema = z
  .object({
    maxBanks: z.number().int().positive().nullable(),
    maxMobileDevices: z.number().int().min(1).max(100),
    advancedReports: z.boolean(),
    businessFeatures: z.boolean(),
  })
  .strict();

export const signedLicensePayloadSchema = z
  .object({
    licenseId: uuidSchema,
    accountId: uuidSchema,
    tier: subscriptionTierSchema,
    entitlements: licenseEntitlementsSchema,
    issuedAt: isoTimestampSchema,
    expiresAt: isoTimestampSchema,
    signatureAlgorithm: z.literal('Ed25519'),
    keyId: z.string().min(3).max(80),
  })
  .strict();

export const signedLicenseEnvelopeSchema = z
  .object({
    payloadJson: z.string().min(2).max(4096),
    signatureBase64: z.string().min(40).max(256),
  })
  .strict();

export const registerUserRequestSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('ایمیل معتبر نیست.').max(160),
    password: z
      .string()
      .min(10, 'رمز عبور باید حداقل ۱۰ کاراکتر باشد.')
      .max(128, 'رمز عبور نباید بیش از ۱۲۸ کاراکتر باشد.'),
    displayName: z.string().trim().min(1).max(80).optional(),
    phoneNumber: phoneNumberSchema.optional(),
  })
  .strict();

export const loginRequestSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('ایمیل معتبر نیست.').max(160),
    password: z.string().min(1, 'رمز عبور الزامی است.').max(128),
  })
  .strict();

export const registerDeviceRequestSchema = z
  .object({
    deviceLabel: z.string().trim().min(2).max(80),
    platform: z.enum(['WEB', 'ANDROID']),
    deviceFingerprint: z.string().trim().min(12).max(128),
  })
  .strict();

export const issueLicenseRequestSchema = z
  .object({
    tier: subscriptionTierSchema,
    durationDays: z.number().int().min(1).max(366).optional(),
  })
  .strict();

export const pinnedLicensePublicKeySchema = z
  .object({
    keyId: z.string().min(3).max(80),
    algorithm: z.literal('Ed25519'),
    publicKeySpkiBase64: z.string().min(40).max(256),
    ephemeralDevKey: z.boolean(),
  })
  .strict();

// Recurring Transaction Scheduling & Reminders

export const recurrenceFrequencySchema = z.enum(['WEEKLY', 'MONTHLY', 'YEARLY']);

export const recurringTransactionTypeSchema = z.enum(['INCOME', 'EXPENSE', 'REFUND', 'FEE']);

export const recurringTransactionSchema = z.object({
  id: uuidSchema,
  title: z.string().trim().min(1, 'عنوان الزامی است.').max(100),
  accountId: uuidSchema,
  type: recurringTransactionTypeSchema,
  amount: safePositiveIntegerAmountSchema,
  currency: currencyCodeSchema,
  normalizedAmountIrr: safePositiveIntegerAmountSchema.optional(),
  categoryId: uuidSchema.optional(),
  description: z.string().max(500).optional(),
  frequency: recurrenceFrequencySchema,
  startDate: isoTimestampSchema,
  endDate: isoTimestampSchema.optional(),
  nextDueAt: isoTimestampSchema,
  reminderDaysBefore: z.number().int().min(0).max(30),
  autoRecord: z.boolean(),
  isActive: z.boolean(),
  occurrenceCount: z.number().int().min(0),
  lastProcessedDueAt: isoTimestampSchema.optional(),
  lastNotifiedForDueAt: isoTimestampSchema.optional(),
  createdAt: isoTimestampSchema,
  updatedAt: isoTimestampSchema,
  deletedAt: isoTimestampSchema.optional(),
});

