import {
  accountSchema,
  appSettingsSchema,
  bankSchema,
  categorySchema,
  transactionAuditSchema,
  transactionSchema,
} from '@bank-manager/validation';
import { FORBIDDEN_SERVER_FIELDS } from '@bank-manager/security';
import type { BackupValidationReport, BmBackupPayload } from './format';

const FORBIDDEN_BACKUP_KEYS = new Set([
  ...FORBIDDEN_SERVER_FIELDS,
  'androidKeystoreKey',
  'keystoreKey',
  'authToken',
  'loginToken',
  'refreshToken',
  'password',
]);

function scanForbiddenKeys(value: unknown, path: string, errors: string[]): void {
  if (value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      scanForbiddenKeys(value[i], `${path}[${String(i)}]`, errors);
    }
    return;
  }
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_BACKUP_KEYS.has(key)) {
      errors.push(`Forbidden secret field "${key}" detected at ${path}.${key}.`);
    }
    scanForbiddenKeys(nested, `${path}.${key}`, errors);
  }
}

/**
 * Fully validates a decrypted `.bmbackup` payload (schemas, forbidden secrets, and foreign keys)
 * BEFORE any modification touches the active local database.
 */
export function validateBackupPayload(
  rawPayload: unknown,
  formatVersion: string,
): { readonly report: BackupValidationReport; readonly payload?: BmBackupPayload } {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (rawPayload === null || typeof rawPayload !== 'object') {
    return {
      report: {
        valid: false,
        formatVersion,
        errors: ['Decrypted backup payload is not a JSON object.'],
        warnings,
      },
    };
  }

  scanForbiddenKeys(rawPayload, 'payload', errors);
  const obj = rawPayload as Record<string, unknown>;

  const banksRaw = Array.isArray(obj['banks']) ? obj['banks'] : null;
  const accountsRaw = Array.isArray(obj['accounts']) ? obj['accounts'] : null;
  const transactionsRaw = Array.isArray(obj['transactions']) ? obj['transactions'] : null;
  const categoriesRaw = Array.isArray(obj['categories']) ? obj['categories'] : null;
  const auditsRaw = Array.isArray(obj['transactionAudits']) ? obj['transactionAudits'] : null;
  const settingsRaw = obj['appSettings'];

  if (banksRaw === null) errors.push('Missing or invalid "banks" array.');
  if (accountsRaw === null) errors.push('Missing or invalid "accounts" array.');
  if (transactionsRaw === null) errors.push('Missing or invalid "transactions" array.');
  if (categoriesRaw === null) errors.push('Missing or invalid "categories" array.');
  if (auditsRaw === null) errors.push('Missing or invalid "transactionAudits" array.');

  const settingsRes = appSettingsSchema.safeParse(settingsRaw);
  if (!settingsRes.success) {
    errors.push(`Invalid appSettings: ${settingsRes.error.issues[0]?.message ?? 'schema error'}`);
  }

  if (
    banksRaw === null ||
    accountsRaw === null ||
    transactionsRaw === null ||
    categoriesRaw === null ||
    auditsRaw === null ||
    !settingsRes.success
  ) {
    return {
      report: { valid: false, formatVersion, errors, warnings },
    };
  }

  const bankIds = new Set<string>();
  const accountIds = new Set<string>();
  const categoryIds = new Set<string>();

  for (let i = 0; i < banksRaw.length; i += 1) {
    const res = bankSchema.safeParse(banksRaw[i]);
    if (!res.success) {
      errors.push(`banks[${String(i)}]: ${res.error.issues[0]?.message ?? 'invalid'}`);
    } else {
      bankIds.add(res.data.id);
    }
  }

  for (let i = 0; i < accountsRaw.length; i += 1) {
    const res = accountSchema.safeParse(accountsRaw[i]);
    if (!res.success) {
      errors.push(`accounts[${String(i)}]: ${res.error.issues[0]?.message ?? 'invalid'}`);
    } else {
      accountIds.add(res.data.id);
      if (!bankIds.has(res.data.bankId)) {
        errors.push(`accounts[${String(i)}]: references missing bankId "${res.data.bankId}".`);
      }
    }
  }

  for (let i = 0; i < categoriesRaw.length; i += 1) {
    const res = categorySchema.safeParse(categoriesRaw[i]);
    if (!res.success) {
      errors.push(`categories[${String(i)}]: ${res.error.issues[0]?.message ?? 'invalid'}`);
    } else {
      categoryIds.add(res.data.id);
    }
  }

  for (let i = 0; i < transactionsRaw.length; i += 1) {
    const res = transactionSchema.safeParse(transactionsRaw[i]);
    if (!res.success) {
      errors.push(`transactions[${String(i)}]: ${res.error.issues[0]?.message ?? 'invalid'}`);
    } else {
      if (!accountIds.has(res.data.accountId)) {
        errors.push(
          `transactions[${String(i)}]: references missing accountId "${res.data.accountId}".`,
        );
      }
      if (res.data.categoryId !== undefined && !categoryIds.has(res.data.categoryId)) {
        warnings.push(
          `transactions[${String(i)}]: references unknown categoryId "${res.data.categoryId}".`,
        );
      }
    }
  }

  for (let i = 0; i < auditsRaw.length; i += 1) {
    const res = transactionAuditSchema.safeParse(auditsRaw[i]);
    if (!res.success) {
      errors.push(`transactionAudits[${String(i)}]: ${res.error.issues[0]?.message ?? 'invalid'}`);
    }
  }

  const rawSmsCount = Array.isArray(obj['rawSmsMessages']) ? obj['rawSmsMessages'].length : 0;

  if (errors.length > 0) {
    return {
      report: { valid: false, formatVersion, errors, warnings },
    };
  }

  const payload = rawPayload as BmBackupPayload;
  return {
    payload,
    report: {
      valid: true,
      formatVersion,
      errors: [],
      warnings,
      counts: {
        banks: payload.banks.length,
        accounts: payload.accounts.length,
        transactions: payload.transactions.length,
        categories: payload.categories.length,
        transactionAudits: payload.transactionAudits.length,
        rawSmsMessages: rawSmsCount,
      },
    },
  };
}
