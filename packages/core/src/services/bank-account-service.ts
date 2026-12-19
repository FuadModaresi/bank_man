import type {
  Account,
  AccountIdentifier,
  AccountRepository,
  AccountSmsFormatProfile,
  AccountType,
  Bank,
  BankRepository,
  CurrencyCode,
  EntityId,
  LicenseEntitlements,
} from '@bank-manager/types';
import { DomainRuleError } from '../errors';
import { type Clock, cryptoIdGenerator, type IdGenerator, systemClock } from '../ports';

export interface CreateBankInput {
  readonly nameFa: string;
  readonly nameEn?: string;
  readonly code?: string;
  readonly smsSenders?: readonly string[];
}

export interface CreateAccountInput {
  readonly bankId: EntityId;
  readonly title: string;
  readonly type: AccountType;
  readonly currency: CurrencyCode;
  readonly identifiers?: readonly Omit<AccountIdentifier, 'id'>[];
  readonly smsFormatProfile?: AccountSmsFormatProfile;
}

export interface UpdateAccountInput {
  readonly title?: string;
  readonly type?: AccountType;
  readonly isDisabled?: boolean;
  readonly identifiers?: readonly AccountIdentifier[];
  readonly smsFormatProfile?: AccountSmsFormatProfile | null;
}

function normalizeSenderEntry(raw: string): string {
  return raw.replace(/\s+/g, '').replace(/^\+98/, '0').trim().toUpperCase();
}

function assertMaskedValue(value: string): void {
  const digitsOnly = value.replace(/[\s-]/g, '');
  if (/^\d{16}$/.test(digitsOnly)) {
    throw new DomainRuleError(
      'UNMASKED_CARD_FORBIDDEN',
      'Full 16-digit card numbers (PAN) must never be stored. Store a masked identifier instead.',
    );
  }
}

function assertSafeSmsFormatProfile(profile: AccountSmsFormatProfile): void {
  if (/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/.test(profile.redactedTemplate)) {
    throw new DomainRuleError(
      'UNMASKED_CARD_FORBIDDEN',
      'Redacted SMS template must never contain an unmasked 16-digit card number.',
    );
  }
}

export interface BankAccountServiceDeps {
  readonly banks: BankRepository;
  readonly accounts: AccountRepository;
  readonly clock?: Clock;
  readonly ids?: IdGenerator;
  /** Optional entitlement hook for bank limits (never restricts reading existing data). */
  readonly getEntitlements?: () => Promise<LicenseEntitlements>;
}

/**
 * Domain service managing Banks and Accounts strictly as distinct entities.
 * Never stores unmasked 16-digit PANs.
 */
export class BankAccountService {
  private readonly clock: Clock;
  private readonly ids: IdGenerator;

  constructor(private readonly deps: BankAccountServiceDeps) {
    this.clock = deps.clock ?? systemClock;
    this.ids = deps.ids ?? cryptoIdGenerator;
  }

  async createBank(input: CreateBankInput): Promise<Bank> {
    const trimmedFa = input.nameFa.trim();
    if (trimmedFa.length === 0) {
      throw new DomainRuleError('VALIDATION_ERROR', 'Bank name (Persian) is required.');
    }

    if (this.deps.getEntitlements !== undefined) {
      const entitlements = await this.deps.getEntitlements();
      if (entitlements.maxBanks !== null) {
        const activeBanks = await this.deps.banks.listAll({ activeOnly: true });
        if (activeBanks.length >= entitlements.maxBanks) {
          throw new DomainRuleError(
            'ENTITLEMENT_LIMIT_REACHED',
            `Current plan allows at most ${String(entitlements.maxBanks)} active bank(s). Existing data remains fully readable.`,
          );
        }
      }
    }

    const now = this.clock.nowIso();
    const smsSenders = Array.from(
      new Set((input.smsSenders ?? []).map(normalizeSenderEntry).filter((s) => s.length > 0)),
    );

    const bank: Bank = {
      id: this.ids.nextId(),
      nameFa: trimmedFa,
      smsSenders,
      isActive: true,
      createdAt: now,
      updatedAt: now,
      ...(input.nameEn !== undefined && input.nameEn.trim().length > 0
        ? { nameEn: input.nameEn.trim() }
        : {}),
      ...(input.code !== undefined && input.code.trim().length > 0
        ? { code: input.code.trim().toUpperCase() }
        : {}),
    };

    await this.deps.banks.upsert(bank);
    return bank;
  }

  async createAccount(input: CreateAccountInput): Promise<Account> {
    const bank = await this.deps.banks.getById(input.bankId);
    if (bank === null) {
      throw new DomainRuleError('NOT_FOUND', 'Referenced bank does not exist.');
    }

    const title = input.title.trim();
    if (title.length === 0) {
      throw new DomainRuleError('VALIDATION_ERROR', 'Account title is required.');
    }

    const identifiers: AccountIdentifier[] = (input.identifiers ?? []).map((ident) => {
      assertMaskedValue(ident.maskedValue);
      return {
        id: this.ids.nextId(),
        kind: ident.kind,
        maskedValue: ident.maskedValue.trim(),
        ...(ident.last4 !== undefined ? { last4: ident.last4 } : {}),
        ...(ident.label !== undefined ? { label: ident.label.trim() } : {}),
      };
    });

    if (input.smsFormatProfile !== undefined) {
      assertSafeSmsFormatProfile(input.smsFormatProfile);
    }

    const now = this.clock.nowIso();
    const account: Account = {
      id: this.ids.nextId(),
      bankId: bank.id,
      title,
      type: input.type,
      currency: input.currency,
      identifiers,
      isDisabled: false,
      createdAt: now,
      updatedAt: now,
      ...(input.smsFormatProfile !== undefined
        ? { smsFormatProfile: input.smsFormatProfile }
        : {}),
    };

    await this.deps.accounts.upsert(account);
    return account;
  }

  async updateAccount(accountId: EntityId, patch: UpdateAccountInput): Promise<Account> {
    const existing = await this.deps.accounts.getById(accountId);
    if (existing === null || existing.deletedAt !== undefined) {
      throw new DomainRuleError('NOT_FOUND', 'Account not found.');
    }

    if (patch.identifiers !== undefined) {
      for (const ident of patch.identifiers) {
        assertMaskedValue(ident.maskedValue);
      }
    }
    if (patch.smsFormatProfile !== undefined && patch.smsFormatProfile !== null) {
      assertSafeSmsFormatProfile(patch.smsFormatProfile);
    }

    const { smsFormatProfile: _oldProfile, ...baseExisting } = existing;
    const nextProfile =
      patch.smsFormatProfile === null
        ? undefined
        : (patch.smsFormatProfile ?? existing.smsFormatProfile);

    const updated: Account = {
      ...baseExisting,
      ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
      ...(patch.type !== undefined ? { type: patch.type } : {}),
      ...(patch.isDisabled !== undefined ? { isDisabled: patch.isDisabled } : {}),
      ...(patch.identifiers !== undefined ? { identifiers: patch.identifiers } : {}),
      ...(nextProfile !== undefined ? { smsFormatProfile: nextProfile } : {}),
      updatedAt: this.clock.nowIso(),
    };

    await this.deps.accounts.upsert(updated);
    return updated;
  }

  async disableAccount(accountId: EntityId): Promise<Account> {
    return this.updateAccount(accountId, { isDisabled: true });
  }
}
