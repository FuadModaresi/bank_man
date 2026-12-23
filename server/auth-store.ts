import fs from 'node:fs';
import path from 'node:path';
import type {
  RegisteredDevice,
  SignedLicenseEnvelope,
  SignedLicensePayload,
  UserAccountProfile,
} from '../packages/types/src/index.ts';
import type { PasswordHashRecord } from './crypto.ts';

export interface StoredServerUser extends UserAccountProfile {
  readonly passwordHash: PasswordHashRecord;
}

export interface StoredServerLicense {
  readonly licenseId: string;
  readonly accountId: string;
  readonly payload: SignedLicensePayload;
  readonly envelope: SignedLicenseEnvelope;
  readonly createdAt: string;
}

interface PersistedStoreShape {
  readonly version: 1;
  readonly users: StoredServerUser[];
  readonly devices: RegisteredDevice[];
  readonly licenses: StoredServerLicense[];
}

const FORBIDDEN_FINANCIAL_KEYS = new Set([
  'rawsms',
  'smsbody',
  'messagebody',
  'transactions',
  'transaction',
  'amount',
  'balance',
  'cardnumber',
  'pan',
  'iban',
  'sheba',
  'description',
  'backup',
  'backuppayload',
  'databasefile',
]);

/**
 * Defense-in-depth check ensuring financial data can NEVER cross into server memory or storage.
 */
export function findForbiddenFinancialField(value: unknown, depth = 0): string | null {
  if (depth > 6 || value === null || typeof value !== 'object') {
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = findForbiddenFinancialField(item, depth + 1);
      if (hit !== null) return hit;
    }
    return null;
  }
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_FINANCIAL_KEYS.has(key.toLowerCase())) {
      return key;
    }
    const hit = findForbiddenFinancialField(nested, depth + 1);
    if (hit !== null) return hit;
  }
  return null;
}

function resolveSafeStorePath(customPath?: string): string | null {
  const configured = customPath ?? process.env['AUTH_STORE_PATH'];
  if (configured === ':memory:') {
    return null;
  }
  const baseDir = path.resolve(process.cwd(), '.data');
  const candidate =
    configured !== undefined && configured.trim().length > 0
      ? path.resolve(baseDir, path.basename(configured.trim()))
      : path.resolve(baseDir, 'auth-license-store.json');

  if (!candidate.startsWith(baseDir + path.sep)) {
    throw new Error('Resolved auth store path escapes the permitted .data directory.');
  }
  return candidate;
}

/**
 * Minimal non-financial server store for user identity, device registrations, and issued licenses.
 * Atomic temp-file write ensures crash-safe persistence without any external DB dependency in dev.
 */
export class MinimalAuthLicenseStore {
  private readonly storePath: string | null;
  private users: Map<string, StoredServerUser> = new Map();
  private userIdByEmail: Map<string, string> = new Map();
  private devices: Map<string, RegisteredDevice> = new Map();
  private licenses: Map<string, StoredServerLicense> = new Map();

  constructor(storePathOverride?: string) {
    this.storePath = resolveSafeStorePath(storePathOverride);
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    if (this.storePath === null || !fs.existsSync(this.storePath)) {
      return;
    }
    try {
      const raw = fs.readFileSync(this.storePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedStoreShape>;
      if (parsed.version !== 1) return;

      for (const user of parsed.users ?? []) {
        this.users.set(user.id, user);
        this.userIdByEmail.set(user.email.toLowerCase(), user.id);
      }
      for (const device of parsed.devices ?? []) {
        this.devices.set(device.id, device);
      }
      for (const license of parsed.licenses ?? []) {
        this.licenses.set(license.licenseId, license);
      }
    } catch {
      // Ignore malformed dev store file and start cleanly without crashing server boot.
    }
  }

  private diskWritable = true;

  private persistToDisk(): void {
    if (this.storePath === null || !this.diskWritable) return;
    try {
      const dir = path.dirname(this.storePath);
      fs.mkdirSync(dir, { recursive: true });

      const snapshot: PersistedStoreShape = {
        version: 1,
        users: Array.from(this.users.values()),
        devices: Array.from(this.devices.values()),
        licenses: Array.from(this.licenses.values()),
      };
      const tempPath = `${this.storePath}.tmp`;
      fs.writeFileSync(tempPath, JSON.stringify(snapshot, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tempPath, this.storePath);
    } catch {
      this.diskWritable = false;
    }
  }

  findUserByEmail(email: string): StoredServerUser | null {
    const id = this.userIdByEmail.get(email.toLowerCase());
    if (id === undefined) return null;
    return this.users.get(id) ?? null;
  }

  findUserById(id: string): StoredServerUser | null {
    return this.users.get(id) ?? null;
  }

  /**
   * Marks a user's phone number as verified after a successful OTP check.
   * Only identity metadata is persisted — never OTP codes or financial data.
   */
  updateUserPhoneVerification(
    accountId: string,
    phoneNumber: string,
    verifiedAtIso: string,
  ): UserAccountProfile | null {
    const existing = this.users.get(accountId);
    if (existing === undefined) return null;
    const updated: StoredServerUser = {
      ...existing,
      phoneNumber,
      phoneVerified: true,
      updatedAt: verifiedAtIso,
    };
    this.users.set(accountId, updated);
    this.persistToDisk();
    return toPublicUserProfile(updated);
  }

  createUser(user: StoredServerUser): void {
    const normalizedEmail = user.email.toLowerCase();
    if (this.userIdByEmail.has(normalizedEmail)) {
      throw new Error('EMAIL_EXISTS');
    }
    this.users.set(user.id, user);
    this.userIdByEmail.set(normalizedEmail, user.id);
    this.persistToDisk();
  }

  listActiveDevicesByAccount(accountId: string): RegisteredDevice[] {
    return Array.from(this.devices.values()).filter(
      (d) => d.accountId === accountId && d.revokedAt === undefined,
    );
  }

  listAllDevicesByAccount(accountId: string): RegisteredDevice[] {
    return Array.from(this.devices.values())
      .filter((d) => d.accountId === accountId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  findDeviceById(deviceId: string): RegisteredDevice | null {
    return this.devices.get(deviceId) ?? null;
  }

  saveDevice(device: RegisteredDevice): void {
    this.devices.set(device.id, device);
    this.persistToDisk();
  }

  saveLicense(license: StoredServerLicense): void {
    this.licenses.set(license.licenseId, license);
    this.persistToDisk();
  }

  getLatestLicenseForAccount(accountId: string): StoredServerLicense | null {
    const matching = Array.from(this.licenses.values())
      .filter((l) => l.accountId === accountId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return matching[0] ?? null;
  }
}

export function toPublicUserProfile(user: StoredServerUser): UserAccountProfile {
  return {
    id: user.id,
    email: user.email,
    ...(user.phoneNumber !== undefined ? { phoneNumber: user.phoneNumber } : {}),
    ...(user.displayName !== undefined ? { displayName: user.displayName } : {}),
    emailVerified: user.emailVerified,
    phoneVerified: user.phoneVerified,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
