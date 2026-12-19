import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type {
  Account,
  AppSettings,
  BackupHistory,
  Bank,
  Category,
  LicenseEvaluation,
  PinnedLicensePublicKey,
  RawSmsMessage,
  RecurringTransaction,
  SignedLicenseEnvelope,
  SmsBridgeCapabilities,
  SmsIngestionQueueStatus,
  StoredLicenseRecord,
  Transaction,
  UserAccountProfile,
} from '@bank-manager/types';
import {
  BankAccountService,
  CategoryService,
  estimateRecurringMonthlySummary,
  evaluateLicenseAccess,
  evaluateRecurringStatus,
  type RecurringMonthlyEstimate,
  RecurringTransactionService,
  TransactionService,
  WebUnsupportedSmsBridge,
} from '@bank-manager/core';
import { WebCryptoEd25519LicenseVerifier } from '@bank-manager/security';
import { createDefaultAppSettings } from '@bank-manager/backup';
import { DexieDatabaseAdapter } from '@bank-manager/database';
import {
  applyThemeToDocument,
  getShirazTheme,
  loadSavedColorMode,
  loadSavedThemeId,
  saveColorMode,
  saveThemeId,
  type ShirazThemeId,
  type ThemeColorMode,
} from '../config/shirazThemes';

export interface BankManagerContextValue {
  readonly isLoading: boolean;
  readonly initError: string | null;
  readonly adapter: DexieDatabaseAdapter;
  readonly bankAccountService: BankAccountService;
  readonly categoryService: CategoryService;
  readonly transactionService: TransactionService;
  readonly recurringService: RecurringTransactionService;
  readonly smsBridge: WebUnsupportedSmsBridge;
  readonly smsCapabilities: SmsBridgeCapabilities | null;
  readonly smsQueueStatus: SmsIngestionQueueStatus | null;
  readonly banks: readonly Bank[];
  readonly accounts: readonly Account[];
  readonly categories: readonly Category[];
  readonly transactions: readonly Transaction[];
  readonly recurringRules: readonly RecurringTransaction[];
  readonly recurringSummary: RecurringMonthlyEstimate;
  readonly rawSmsMessages: readonly RawSmsMessage[];
  readonly backupHistory: readonly BackupHistory[];
  readonly settings: AppSettings;
  readonly themeId: ShirazThemeId;
  readonly setThemeId: (id: ShirazThemeId) => void;
  readonly colorMode: ThemeColorMode;
  readonly setColorMode: (mode: ThemeColorMode) => void;
  readonly toggleColorMode: () => void;
  // Phase 8 — Memory-only session token + offline-verified Ed25519 license cached in IndexedDB
  readonly sessionUser: UserAccountProfile | null;
  readonly accessToken: string | null;
  readonly storedLicense: StoredLicenseRecord | null;
  readonly licenseEvaluation: LicenseEvaluation;
  readonly setSession: (user: UserAccountProfile | null, token: string | null) => void;
  readonly saveAndVerifyLicense: (
    envelope: SignedLicenseEnvelope,
    pinnedPublicKey: PinnedLicensePublicKey,
  ) => Promise<LicenseEvaluation>;
  readonly reverifyStoredLicenseOffline: () => Promise<LicenseEvaluation>;
  readonly clearCachedLicense: () => Promise<void>;
  readonly refreshAll: () => Promise<void>;
  readonly updateSettings: (patch: Partial<Omit<AppSettings, 'id' | 'includeRawSmsInBackupByDefault'>>) => Promise<void>;
  readonly toast: { readonly message: string; readonly tone: 'success' | 'error' } | null;
  readonly notify: (message: string, tone?: 'success' | 'error') => void;
  readonly clearToast: () => void;
}

const BankManagerContext = createContext<BankManagerContextValue | null>(null);

const UNCONFIGURED_EVALUATION: LicenseEvaluation = evaluateLicenseAccess({
  valid: false,
  status: 'UNCONFIGURED',
});

export function BankManagerProvider({ children }: { readonly children: ReactNode }) {
  const adapter = useMemo(() => new DexieDatabaseAdapter({ encryptSensitiveFields: true }), []);
  const smsBridge = useMemo(() => new WebUnsupportedSmsBridge(), []);

  const bankAccountService = useMemo(
    () =>
      new BankAccountService({
        banks: adapter.repositories.banks,
        accounts: adapter.repositories.accounts,
      }),
    [adapter],
  );

  const categoryService = useMemo(
    () => new CategoryService({ categories: adapter.repositories.categories }),
    [adapter],
  );

  const transactionService = useMemo(
    () =>
      new TransactionService({
        transactions: adapter.repositories.transactions,
        accounts: adapter.repositories.accounts,
        banks: adapter.repositories.banks,
      }),
    [adapter],
  );

  const recurringService = useMemo(
    () =>
      new RecurringTransactionService({
        recurringTransactions: adapter.repositories.recurringTransactions,
        accounts: adapter.repositories.accounts,
        transactionService,
      }),
    [adapter, transactionService],
  );

  const [isLoading, setIsLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);
  const [banks, setBanks] = useState<readonly Bank[]>([]);
  const [accounts, setAccounts] = useState<readonly Account[]>([]);
  const [categories, setCategories] = useState<readonly Category[]>([]);
  const [transactions, setTransactions] = useState<readonly Transaction[]>([]);
  const [recurringRules, setRecurringRules] = useState<readonly RecurringTransaction[]>([]);
  const [rawSmsMessages, setRawSmsMessages] = useState<readonly RawSmsMessage[]>([]);
  const [backupHistory, setBackupHistory] = useState<readonly BackupHistory[]>([]);
  const [settings, setSettings] = useState<AppSettings>(() =>
    createDefaultAppSettings(new Date().toISOString()),
  );
  const [themeId, setThemeIdState] = useState<ShirazThemeId>(() => loadSavedThemeId());
  const [colorMode, setColorModeState] = useState<ThemeColorMode>(() => loadSavedColorMode());
  const [smsCapabilities, setSmsCapabilities] = useState<SmsBridgeCapabilities | null>(null);
  const [smsQueueStatus, setSmsQueueStatus] = useState<SmsIngestionQueueStatus | null>(null);
  // Session token is kept strictly in React memory (never persisted in localStorage/sessionStorage).
  const [sessionUser, setSessionUser] = useState<UserAccountProfile | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [storedLicense, setStoredLicense] = useState<StoredLicenseRecord | null>(null);
  const [licenseEvaluation, setLicenseEvaluation] =
    useState<LicenseEvaluation>(UNCONFIGURED_EVALUATION);

  const [toast, setToast] = useState<{
    readonly message: string;
    readonly tone: 'success' | 'error';
  } | null>(null);

  const notify = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ message, tone });
  }, []);

  const clearToast = useCallback(() => setToast(null), []);

  const setThemeId = useCallback(
    (nextId: ShirazThemeId) => {
      setThemeIdState(nextId);
      saveThemeId(nextId);
      applyThemeToDocument(nextId, colorMode);
      const theme = getShirazTheme(nextId);
      notify(`تم «${theme.nameFa}» فعال شد.`);
    },
    [colorMode, notify],
  );

  const setColorMode = useCallback(
    (nextMode: ThemeColorMode) => {
      setColorModeState(nextMode);
      saveColorMode(nextMode);
      applyThemeToDocument(themeId, nextMode);
      notify(nextMode === 'dark' ? 'حالت شب (تاریک) فعال شد.' : 'حالت روز (روشن) فعال شد.');
    },
    [notify, themeId],
  );

  const toggleColorMode = useCallback(() => {
    setColorMode(colorMode === 'dark' ? 'light' : 'dark');
  }, [colorMode, setColorMode]);

  useEffect(() => {
    if (toast === null) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const setSession = useCallback((user: UserAccountProfile | null, token: string | null) => {
    setSessionUser(user);
    setAccessToken(token);
  }, []);

  const verifyRecordOffline = useCallback(async (record: StoredLicenseRecord | null) => {
    if (record === null) {
      setLicenseEvaluation(UNCONFIGURED_EVALUATION);
      return UNCONFIGURED_EVALUATION;
    }
    const verifier = new WebCryptoEd25519LicenseVerifier(record.pinnedPublicKey);
    const verification = await verifier.verify(record.envelope, new Date().toISOString());
    const evaluation = evaluateLicenseAccess(verification);
    setLicenseEvaluation(evaluation);
    return evaluation;
  }, []);

  const saveAndVerifyLicense = useCallback(
    async (envelope: SignedLicenseEnvelope, pinnedPublicKey: PinnedLicensePublicKey) => {
      const record: StoredLicenseRecord = {
        id: 'current-license-v1',
        envelope,
        pinnedPublicKey,
        cachedAt: new Date().toISOString(),
      };
      await adapter.saveStoredLicense(record);
      setStoredLicense(record);
      return verifyRecordOffline(record);
    },
    [adapter, verifyRecordOffline],
  );

  const reverifyStoredLicenseOffline = useCallback(async () => {
    const latest = await adapter.getStoredLicense();
    setStoredLicense(latest);
    return verifyRecordOffline(latest);
  }, [adapter, verifyRecordOffline]);

  const clearCachedLicense = useCallback(async () => {
    await adapter.clearStoredLicense();
    setStoredLicense(null);
    setLicenseEvaluation(UNCONFIGURED_EVALUATION);
  }, [adapter]);

  const refreshAll = useCallback(async () => {
    const [
      loadedBanks,
      loadedAccounts,
      loadedCategories,
      loadedTxs,
      loadedRecurring,
      loadedPendingSms,
      loadedFailedSms,
      loadedReviewSms,
      loadedHistory,
      loadedSettings,
      loadedLicense,
    ] = await Promise.all([
      adapter.repositories.banks.listAll(),
      adapter.repositories.accounts.listAll({ includeDisabled: true, includeDeleted: false }),
      adapter.repositories.categories.listAll({ includeDeleted: false }),
      adapter.repositories.transactions.query({ includeDeleted: false }),
      adapter.repositories.recurringTransactions.listAll({ includeDeleted: false }),
      adapter.repositories.rawSms.listByStatus('PENDING', 100),
      adapter.repositories.rawSms.listByStatus('FAILED', 100),
      adapter.repositories.rawSms.listByStatus('NEEDS_REVIEW', 100),
      adapter.repositories.backupHistory.listRecent(30),
      adapter.repositories.settings.get(),
      adapter.getStoredLicense(),
    ]);

    setBanks(loadedBanks);
    setAccounts(loadedAccounts);
    setCategories(loadedCategories);
    setTransactions(loadedTxs);
    setRecurringRules(loadedRecurring);
    setRawSmsMessages([...loadedPendingSms, ...loadedFailedSms, ...loadedReviewSms]);
    setBackupHistory(loadedHistory);
    setStoredLicense(loadedLicense);
    await verifyRecordOffline(loadedLicense);

    if (loadedSettings !== null) {
      setSettings(loadedSettings);
    } else {
      const defaults = createDefaultAppSettings(new Date().toISOString());
      await adapter.repositories.settings.save(defaults);
      setSettings(defaults);
    }
  }, [adapter, verifyRecordOffline]);

  const updateSettings = useCallback(
    async (patch: Partial<Omit<AppSettings, 'id' | 'includeRawSmsInBackupByDefault'>>) => {
      const next: AppSettings = {
        ...settings,
        ...patch,
        id: 'singleton',
        includeRawSmsInBackupByDefault: false,
        updatedAt: new Date().toISOString(),
      };
      await adapter.repositories.settings.save(next);
      setSettings(next);
      notify('تنظیمات محلی ذخیره شد.');
    },
    [adapter, notify, settings],
  );

  const dispatchBrowserReminders = useCallback(
    async (rules: readonly RecurringTransaction[]) => {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (Notification.permission !== 'granted') return;

      const nowIso = new Date().toISOString();
      for (const rule of rules) {
        const status = evaluateRecurringStatus(rule, nowIso);
        if (!status.needsReminder) continue;
        if (rule.lastNotifiedForDueAt === rule.nextDueAt) continue;

        const body =
          status.state === 'OVERDUE'
            ? `سررسید «${rule.title}» گذشته است.`
            : status.state === 'DUE_TODAY'
              ? `سررسید «${rule.title}» امروز است.`
              : `یادآور: سررسید «${rule.title}» نزدیک است.`;

        try {
          new Notification('Bank Manager — یادآور تراکنش دوره‌ای', {
            body,
            tag: `bm-rec-${rule.id}-${rule.nextDueAt.slice(0, 10)}`,
          });
          await recurringService.markNotified(rule.id, rule.nextDueAt);
        } catch {
          // Ignore notification dispatch failures on restricted browsers.
        }
      }
    },
    [recurringService],
  );

  const recurringSummary = useMemo(
    () => estimateRecurringMonthlySummary(recurringRules, new Date().toISOString()),
    [recurringRules],
  );

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        await adapter.initialize();
        const [caps, queue] = await Promise.all([
          smsBridge.getCapabilities(),
          smsBridge.getQueueStatus(),
        ]);
        if (!active) return;
        setSmsCapabilities(caps);
        if (queue.ok && queue.data !== undefined) {
          setSmsQueueStatus(queue.data);
        }
        const autoResult = await recurringService.processAutoRecordRules();
        await refreshAll();
        if (!active) return;
        if (autoResult.postedCount > 0) {
          notify(
            `${autoResult.postedCount.toLocaleString('fa-IR')} تراکنش دوره‌ای خودکار در دفتر کل ثبت شد.`,
          );
        }
        const latestRules = await adapter.repositories.recurringTransactions.listAll({
          includeDeleted: false,
        });
        await dispatchBrowserReminders(latestRules);
      } catch (err) {
        if (!active) return;
        setInitError(
          err instanceof Error
            ? err.message
            : 'خطا در راه‌اندازی دیتابیس محلی رمزنگاری‌شده (IndexedDB).',
        );
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [adapter, dispatchBrowserReminders, notify, recurringService, refreshAll, smsBridge]);

  const value: BankManagerContextValue = {
    isLoading,
    initError,
    adapter,
    bankAccountService,
    categoryService,
    transactionService,
    recurringService,
    smsBridge,
    smsCapabilities,
    smsQueueStatus,
    banks,
    accounts,
    categories,
    transactions,
    recurringRules,
    recurringSummary,
    rawSmsMessages,
    backupHistory,
    settings,
    themeId,
    setThemeId,
    colorMode,
    setColorMode,
    toggleColorMode,
    sessionUser,
    accessToken,
    storedLicense,
    licenseEvaluation,
    setSession,
    saveAndVerifyLicense,
    reverifyStoredLicenseOffline,
    clearCachedLicense,
    refreshAll,
    updateSettings,
    toast,
    notify,
    clearToast,
  };

  return <BankManagerContext.Provider value={value}>{children}</BankManagerContext.Provider>;
}

export function useBankManager(): BankManagerContextValue {
  const ctx = useContext(BankManagerContext);
  if (ctx === null) {
    throw new Error('useBankManager must be used within BankManagerProvider.');
  }
  return ctx;
}
