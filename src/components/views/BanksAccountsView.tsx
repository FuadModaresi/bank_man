import { useState, type FormEvent } from 'react';
import { AlertTriangle, Building2, CheckCircle2, MessageSquareText, Plus, ShieldCheck, X } from 'lucide-react';
import type {
  Account,
  AccountSmsFormatProfile,
  AccountType,
  CurrencyCode,
} from '@bank-manager/types';
import {
  analyzeSampleSms,
  buildSmsFormatProfileFromAnalysis,
  type SampleSmsAnalysis,
} from '@bank-manager/parser';
import { useBankManager } from '../../context/BankManagerContext';
import {
  ACCOUNT_TYPE_LABEL_FA,
  formatDisplayMoneyFromIrr,
  TRANSACTION_TYPE_LABEL_FA,
} from '../../utils/format';
import { HelpTip } from '../ui/HelpTip';
import { Modal } from '../ui/Modal';

const CONFIDENCE_LABEL_FA = {
  HIGH: 'اطمینان بالا',
  MEDIUM: 'اطمینان متوسط',
  LOW: 'اطمینان پایین',
} as const;

export function BanksAccountsView() {
  const { banks, accounts, settings, bankAccountService, refreshAll, notify } = useBankManager();

  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [bankNameFa, setBankNameFa] = useState('');
  const [bankCode, setBankCode] = useState('');
  const [bankSenders, setBankSenders] = useState('');
  const [bankError, setBankError] = useState<string | null>(null);

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [accBankId, setAccBankId] = useState('');
  const [accTitle, setAccTitle] = useState('');
  const [accType, setAccType] = useState<AccountType>('CHECKING');
  const [accCurrency, setAccCurrency] = useState<CurrencyCode>('IRR');
  const [accMaskedCard, setAccMaskedCard] = useState('');
  const [accError, setAccError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Sample latest SMS analysis state (raw text lives ONLY in temporary component memory and is wiped on save/close)
  const [sampleSmsText, setSampleSmsText] = useState('');
  const [smsAnalysis, setSmsAnalysis] = useState<SampleSmsAnalysis | null>(null);
  const [existingProfile, setExistingProfile] = useState<AccountSmsFormatProfile | null>(null);
  const [showManualMapping, setShowManualMapping] = useState(false);
  const [mapAmountLabel, setMapAmountLabel] = useState('');
  const [mapBalanceLabel, setMapBalanceLabel] = useState('');
  const [mapReferenceLabel, setMapReferenceLabel] = useState('');
  const [mapIncomeKeywords, setMapIncomeKeywords] = useState('واریز، بستانکار');
  const [mapExpenseKeywords, setMapExpenseKeywords] = useState('برداشت، خرید، پرداخت');

  const resetSmsSetupState = () => {
    setSampleSmsText('');
    setSmsAnalysis(null);
    setExistingProfile(null);
    setShowManualMapping(false);
    setMapAmountLabel('');
    setMapBalanceLabel('');
    setMapReferenceLabel('');
    setMapIncomeKeywords('واریز، بستانکار');
    setMapExpenseKeywords('برداشت، خرید، پرداخت');
  };

  const closeAccountModal = () => {
    setAccountModalOpen(false);
    resetSmsSetupState();
  };

  const openNewAccount = (bankId: string) => {
    setEditingAccount(null);
    setAccBankId(bankId);
    setAccTitle('');
    setAccType('CHECKING');
    setAccCurrency(settings.displayCurrency);
    setAccMaskedCard('');
    setAccError(null);
    resetSmsSetupState();
    setAccountModalOpen(true);
  };

  const openEditAccount = (account: Account) => {
    setEditingAccount(account);
    setAccBankId(account.bankId);
    setAccTitle(account.title);
    setAccType(account.type);
    setAccCurrency(account.currency);
    setAccMaskedCard(account.identifiers[0]?.maskedValue ?? '');
    setAccError(null);
    resetSmsSetupState();
    if (account.smsFormatProfile !== undefined) {
      setExistingProfile(account.smsFormatProfile);
      setMapAmountLabel(account.smsFormatProfile.amountLabel ?? '');
      setMapBalanceLabel(account.smsFormatProfile.balanceLabel ?? '');
      setMapReferenceLabel(account.smsFormatProfile.referenceLabel ?? '');
      setMapIncomeKeywords(account.smsFormatProfile.incomeKeywords.join('، '));
      setMapExpenseKeywords(account.smsFormatProfile.expenseKeywords.join('، '));
    }
    setAccountModalOpen(true);
  };

  const handleCreateBank = async (e: FormEvent) => {
    e.preventDefault();
    setBankError(null);
    setBusy(true);
    try {
      const senders = bankSenders
        .split(/[,،\n]/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      const createdBank = await bankAccountService.createBank({
        nameFa: bankNameFa,
        ...(bankCode.trim().length > 0 ? { code: bankCode.trim() } : {}),
        smsSenders: senders,
      });
      await refreshAll();
      setBankNameFa('');
      setBankCode('');
      setBankSenders('');
      setBankModalOpen(false);
      notify('بانک جدید ذخیره شد. اکنون می‌توانید اولین حساب و الگوی پیامک آن را تنظیم کنید.');
      openNewAccount(createdBank.id);
    } catch (err) {
      setBankError(err instanceof Error ? err.message : 'ثبت بانک ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  const handleAnalyzeSampleSms = () => {
    const trimmed = sampleSmsText.trim();
    if (trimmed.length === 0) return;

    const result = analyzeSampleSms(trimmed);
    setSmsAnalysis(result);
    setMapAmountLabel(result.detectedAmountLabel ?? '');
    setMapBalanceLabel(result.detectedBalanceLabel ?? '');
    setMapReferenceLabel(result.detectedReferenceLabel ?? '');

    // Auto-fill currency (only on account creation, never mutating an existing account's currency)
    if (editingAccount === null) {
      setAccCurrency(result.suggestedCurrency);
    }
    // Auto-fill masked card/account identifier if user hasn't entered one yet
    if (result.suggestedMaskedIdentifier !== undefined && accMaskedCard.trim().length === 0) {
      setAccMaskedCard(result.suggestedMaskedIdentifier);
    }

    // Automatically open manual mapping controls when detection is incomplete or has warnings
    if (result.confidence !== 'HIGH' || result.warnings.length > 0) {
      setShowManualMapping(true);
    }
  };

  const handleClearSampleAnalysis = () => {
    setSampleSmsText('');
    setSmsAnalysis(null);
    setShowManualMapping(false);
    setMapAmountLabel('');
    setMapBalanceLabel('');
    setMapReferenceLabel('');
  };

  const parseKeywordList = (raw: string): string[] =>
    raw
      .split(/[,،\n]/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
      .slice(0, 12);

  const handleSaveAccount = async (e: FormEvent) => {
    e.preventDefault();
    setAccError(null);
    setBusy(true);
    try {
      const trimmedMask = accMaskedCard.trim();
      const last4Match = /(\d{4})$/.exec(trimmedMask);
      const now = new Date().toISOString();

      // If the user pasted a sample SMS without clicking Analyze yet, analyze it cleanly before discarding raw text.
      let effectiveAnalysis = smsAnalysis;
      if (effectiveAnalysis === null && sampleSmsText.trim().length > 0) {
        effectiveAnalysis = analyzeSampleSms(sampleSmsText.trim());
      }

      let nextProfile: AccountSmsFormatProfile | null | undefined = undefined;
      if (effectiveAnalysis !== null && effectiveAnalysis.redactedTemplate.length > 0) {
        const isManuallyMapped =
          showManualMapping &&
          (mapAmountLabel.trim() !== (effectiveAnalysis.detectedAmountLabel ?? '') ||
            mapBalanceLabel.trim() !== (effectiveAnalysis.detectedBalanceLabel ?? '') ||
            mapReferenceLabel.trim() !== (effectiveAnalysis.detectedReferenceLabel ?? ''));

        nextProfile = buildSmsFormatProfileFromAnalysis({
          analysis: effectiveAnalysis,
          amountLabel: mapAmountLabel || effectiveAnalysis.detectedAmountLabel,
          balanceLabel: mapBalanceLabel || effectiveAnalysis.detectedBalanceLabel,
          referenceLabel: mapReferenceLabel || effectiveAnalysis.detectedReferenceLabel,
          currencyHint: accCurrency,
          incomeKeywords: parseKeywordList(mapIncomeKeywords),
          expenseKeywords: parseKeywordList(mapExpenseKeywords),
          isManuallyMapped,
          updatedAt: now,
        });
      } else if (existingProfile !== null && showManualMapping) {
        nextProfile = {
          ...existingProfile,
          incomeKeywords: parseKeywordList(mapIncomeKeywords),
          expenseKeywords: parseKeywordList(mapExpenseKeywords),
          isManuallyMapped: true,
          updatedAt: now,
          ...(mapAmountLabel.trim().length > 0 ? { amountLabel: mapAmountLabel.trim() } : {}),
          ...(mapBalanceLabel.trim().length > 0 ? { balanceLabel: mapBalanceLabel.trim() } : {}),
          ...(mapReferenceLabel.trim().length > 0
            ? { referenceLabel: mapReferenceLabel.trim() }
            : {}),
        };
      } else if (editingAccount?.smsFormatProfile !== undefined && existingProfile === null) {
        nextProfile = null;
      }

      if (editingAccount !== null) {
        await bankAccountService.updateAccount(editingAccount.id, {
          title: accTitle,
          type: accType,
          ...(trimmedMask.length > 0
            ? {
                identifiers: [
                  {
                    id: editingAccount.identifiers[0]?.id ?? crypto.randomUUID(),
                    kind: 'MASKED_CARD',
                    maskedValue: trimmedMask,
                    ...(last4Match?.[1] !== undefined ? { last4: last4Match[1] } : {}),
                  },
                ],
              }
            : { identifiers: [] }),
          ...(nextProfile !== undefined ? { smsFormatProfile: nextProfile } : {}),
        });
        notify(
          nextProfile !== undefined && nextProfile !== null
            ? 'اطلاعات حساب و الگوی ناشناس‌شده پیامک به‌روزرسانی شد.'
            : 'اطلاعات حساب به‌روزرسانی شد.',
        );
      } else {
        await bankAccountService.createAccount({
          bankId: accBankId || banks[0]?.id || '',
          title: accTitle,
          type: accType,
          currency: accCurrency,
          identifiers:
            trimmedMask.length > 0
              ? [
                  {
                    kind: 'MASKED_CARD',
                    maskedValue: trimmedMask,
                    ...(last4Match?.[1] !== undefined ? { last4: last4Match[1] } : {}),
                  },
                ]
              : [],
          ...(nextProfile !== undefined && nextProfile !== null
            ? { smsFormatProfile: nextProfile }
            : {}),
        });
        notify(
          nextProfile !== undefined && nextProfile !== null
            ? 'حساب جدید ایجاد شد و الگوی ناشناس‌شده پیامک ذخیره گردید (متن اصلی حذف شد).'
            : 'حساب جدید ایجاد شد.',
        );
      }
      await refreshAll();
      closeAccountModal();
    } catch (err) {
      setAccError(err instanceof Error ? err.message : 'ذخیره حساب ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  const toggleDisableAccount = async (account: Account) => {
    try {
      await bankAccountService.updateAccount(account.id, { isDisabled: !account.isDisabled });
      await refreshAll();
      notify(account.isDisabled ? 'حساب مجدداً فعال شد.' : 'حساب غیرفعال شد.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'تغییر وضعیت حساب ناموفق بود.', 'error');
    }
  };

  const activeBankName = banks.find((b) => b.id === accBankId)?.nameFa;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight bm-text">بانک‌ها و حساب‌ها</h1>
            <HelpTip sectionKey="banks" variant="section" />
          </div>
          <p className="mt-1 text-sm bm-text-muted">
            هر بانک می‌تواند چند حساب و چند شناسه ماسک‌شده داشته باشد. ذخیره شماره کارت ۱۶ رقمی کامل مسدود است.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setBankError(null);
            setBankModalOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-lg bm-primary-btn px-4 py-2 text-sm font-medium whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>افزودن بانک</span>
        </button>
      </div>

      {banks.length === 0 ? (
        <section className="rounded-xl border bm-surface px-6 py-12 text-center">
          <Building2 className="mx-auto h-7 w-7 bm-text-subtle" />
          <p className="mt-3 text-sm font-medium bm-text">هنوز بانکی ثبت نشده است</p>
          <p className="mt-1 text-xs bm-text-muted">
            ابتدا یک بانک ایجاد کنید؛ بلافاصله می‌توانید حساب و نمونه آخرین پیامک تراکنش آن را تنظیم نمایید.
          </p>
        </section>
      ) : (
        <div className="space-y-5">
          {banks.map((bank) => {
            const bankAccounts = accounts.filter((a) => a.bankId === bank.id);
            return (
              <section key={bank.id} className="overflow-hidden rounded-xl border bm-surface">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b bm-border px-6 py-4">
                  <div>
                    <h2 className="text-base font-semibold bm-text">
                      {bank.nameFa}
                      {bank.code ? (
                        <span className="mr-2 font-mono text-xs font-normal bm-text-subtle" dir="ltr">
                          {bank.code}
                        </span>
                      ) : null}
                    </h2>
                    <p className="mt-0.5 text-xs bm-text-muted">
                      سرشماره‌های پیامک:{' '}
                      {bank.smsSenders.length > 0 ? (
                        <span className="font-mono" dir="ltr">
                          {bank.smsSenders.join(', ')}
                        </span>
                      ) : (
                        'تعریف‌نشده'
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openNewAccount(bank.id)}
                    className="rounded-lg border bm-btn-secondary px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                  >
                    افزودن حساب
                  </button>
                </div>

                {bankAccounts.length === 0 ? (
                  <p className="px-6 py-6 text-xs bm-text-subtle">
                    هنوز حسابی برای این بانک ثبت نشده است.
                  </p>
                ) : (
                  <div className="divide-y bm-divider">
                    {bankAccounts.map((acc) => (
                      <div
                        key={acc.id}
                        className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="text-sm font-medium bm-text">
                            {acc.title}
                            {acc.isDisabled ? ' · غیرفعال' : ''}
                          </p>
                          <p className="mt-0.5 text-xs bm-text-muted">
                            {ACCOUNT_TYPE_LABEL_FA[acc.type]} · {acc.currency}
                            {acc.identifiers.length > 0 ? (
                              <>
                                {' · '}
                                <span className="font-mono" dir="ltr">
                                  {acc.identifiers.map((i) => i.maskedValue).join(', ')}
                                </span>
                              </>
                            ) : null}
                            {acc.smsFormatProfile !== undefined && (
                              <>
                                {' · '}
                                <span className="bm-accent-text">
                                  قالب پیامک تنظیم‌شده ({CONFIDENCE_LABEL_FA[acc.smsFormatProfile.confidence]})
                                </span>
                              </>
                            )}
                          </p>
                          {acc.lastSmsObservedBalanceIrr !== undefined && (
                            <p className="mt-1 text-xs bm-warning-text">
                              مانده پیامکی تأییدنشده:{' '}
                              <span className="tabular-nums">
                                {formatDisplayMoneyFromIrr(
                                  acc.lastSmsObservedBalanceIrr,
                                  settings.displayCurrency,
                                  settings.locale,
                                )}
                              </span>
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditAccount(acc)}
                            className="rounded-lg border bm-btn-secondary px-3 py-1.5 text-xs font-medium"
                          >
                            ویرایش
                          </button>
                          <button
                            type="button"
                            onClick={() => void toggleDisableAccount(acc)}
                            className="rounded-lg border bm-btn-secondary px-3 py-1.5 text-xs font-medium"
                          >
                            {acc.isDisabled ? 'فعال‌سازی' : 'غیرفعال‌سازی'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Bank Modal */}
      <Modal
        open={bankModalOpen}
        title="افزودن بانک جدید"
        subtitle="پس از ثبت بانک، فرم افزودن حساب و نمونه پیامک آن باز می‌شود."
        onClose={() => setBankModalOpen(false)}
      >
        <form onSubmit={(e) => void handleCreateBank(e)} className="space-y-4">
          <div>
            <div className="mb-1 flex items-center gap-1.5">
              <label className="text-xs font-medium bm-text-muted">نام بانک (فارسی)</label>
              <HelpTip fieldKey="bank.nameFa" />
            </div>
            <input
              type="text"
              required
              value={bankNameFa}
              onChange={(e) => setBankNameFa(e.target.value)}
              placeholder="مثال: بانک شخصی"
              className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
            />
          </div>
          <div>
            <div className="mb-1 flex items-center gap-1.5">
              <label className="text-xs font-medium bm-text-muted">کد اختصاری (اختیاری)</label>
              <HelpTip fieldKey="bank.code" />
            </div>
            <input
              type="text"
              value={bankCode}
              onChange={(e) => setBankCode(e.target.value)}
              placeholder="مثال: BNK1"
              className="w-full rounded-lg border bm-input px-3 py-2 font-mono text-sm"
              dir="ltr"
            />
          </div>
          <div>
            <div className="mb-1 flex items-center gap-1.5">
              <label className="text-xs font-medium bm-text-muted">
                سرشماره‌های پیامک بانکی (با کاما جدا کنید)
              </label>
              <HelpTip fieldKey="bank.senders" />
            </div>
            <input
              type="text"
              value={bankSenders}
              onChange={(e) => setBankSenders(e.target.value)}
              placeholder="مثال: 030000000, +983000123"
              className="w-full rounded-lg border bm-input px-3 py-2 font-mono text-sm"
              dir="ltr"
            />
          </div>
          {bankError && (
            <p className="rounded-lg border bm-negative-soft px-3 py-2 text-xs">
              {bankError}
            </p>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setBankModalOpen(false)}
              className="rounded-lg border bm-btn-secondary px-4 py-2 text-sm"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bm-primary-btn px-4 py-2 text-sm font-medium disabled:opacity-60"
            >
              ذخیره و ادامه
            </button>
          </div>
        </form>
      </Modal>

      {/* Account Modal with Optional Sample SMS Format Detection */}
      <Modal
        open={accountModalOpen}
        title={editingAccount !== null ? 'ویرایش حساب بانکی' : 'افزودن حساب بانکی'}
        subtitle={
          activeBankName
            ? `بانک: ${activeBankName} · شماره کارت فقط به صورت ماسک‌شده ذخیره می‌شود.`
            : 'شماره کارت فقط به صورت ماسک‌شده وارد می‌شود (مثال: 6037-****-****-1234).'
        }
        maxWidthClass="max-w-xl"
        onClose={closeAccountModal}
      >
        <form onSubmit={(e) => void handleSaveAccount(e)} className="space-y-4">
          {/* Optional Recommended Latest Transaction SMS Section */}
          <div className="space-y-3 border-b bm-border pb-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-sm font-semibold bm-text">
                  <MessageSquareText className="h-4 w-4 bm-accent-text shrink-0" />
                  <span>نمونه آخرین پیامک تراکنش</span>
                  <span className="text-xs font-normal bm-text-subtle">(اختیاری · توصیه‌شده)</span>
                  <HelpTip fieldKey="acc.sampleSms" />
                </div>
                <p className="mt-0.5 text-xs leading-5 bm-text-muted">
                  برای شناسایی قالب پیامک‌های این بانک و پر شدن خودکار واحد پول و شناسه حساب، آخرین پیامک تراکنش را بچسبانید. هیچ تراکنشی ثبت نمی‌شود.
                </p>
              </div>
              {smsAnalysis !== null && (
                <button
                  type="button"
                  onClick={handleClearSampleAnalysis}
                  aria-label="پاک کردن تحلیل پیامک"
                  className="rounded-md p-1 bm-text-subtle hover:bg-[var(--bm-surface-muted)] hover:text-[var(--bm-text)]"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <textarea
              rows={3}
              dir="auto"
              value={sampleSmsText}
              onChange={(e) => setSampleSmsText(e.target.value)}
              placeholder="مثال: برداشت مبلغ ۵۰۰,۰۰۰ ریال از کارت 6037-****-****-1234، مانده: ۱۲,۴۰۰,۰۰۰ ریال، پیگیری: 847321، 1405/09/28 14:22"
              className="w-full rounded-lg border bm-input px-3 py-2 text-xs leading-5"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] bm-text-subtle">
                <ShieldCheck className="h-3.5 w-3.5 bm-positive-text shrink-0" />
                متن اصلی پس از استخراج الگو بلافاصله حذف می‌شود.
              </span>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowManualMapping((prev) => !prev)}
                    className="text-xs font-medium bm-text-muted hover:text-[var(--bm-text)] hover:underline whitespace-nowrap"
                  >
                    {showManualMapping ? 'بستن نگاشت دستی' : 'نگاشت دستی فیلدها'}
                  </button>
                  <HelpTip fieldKey="acc.manualMapping" />
                </div>
                <button
                  type="button"
                  disabled={sampleSmsText.trim().length === 0}
                  onClick={handleAnalyzeSampleSms}
                  className="rounded-lg border bm-btn-secondary px-3 py-1.5 text-xs font-medium whitespace-nowrap disabled:opacity-50"
                >
                  تحلیل قالب پیامک
                </button>
              </div>
            </div>

            {/* Analysis Feedback */}
            {smsAnalysis !== null && (
              <div className="space-y-2.5 pt-1">
                <div
                  className={`rounded-lg border px-3.5 py-2.5 text-xs leading-5 ${
                    smsAnalysis.confidence === 'HIGH' && smsAnalysis.warnings.length === 0
                      ? 'bm-positive-soft'
                      : 'bm-warning-banner'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    {smsAnalysis.confidence === 'HIGH' && smsAnalysis.warnings.length === 0 ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>
                      نتیجه تشخیص: {CONFIDENCE_LABEL_FA[smsAnalysis.confidence]}
                      {smsAnalysis.detectedType !== undefined
                        ? ` · نوع نمونه: ${TRANSACTION_TYPE_LABEL_FA[smsAnalysis.detectedType]}`
                        : ''}
                    </span>
                  </div>
                  {smsAnalysis.detectedFields.length > 0 && (
                    <p className="mt-1 opacity-90">
                      موارد شناسایی‌شده: {smsAnalysis.detectedFields.join(' · ')}
                    </p>
                  )}
                  {smsAnalysis.warnings.length > 0 && (
                    <ul className="mt-1.5 list-disc space-y-0.5 pr-4 opacity-95">
                      {smsAnalysis.warnings.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                  )}
                </div>

                {smsAnalysis.redactedTemplate.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[11px] bm-text-muted">
                      الگوی ناشناس‌شده (تنها موردی که ذخیره می‌شود):
                    </p>
                    <pre
                      dir="auto"
                      className="overflow-x-auto whitespace-pre-wrap rounded-lg border bm-border bm-surface-muted px-3 py-2 font-mono text-[11px] leading-5 bm-text"
                    >
                      {smsAnalysis.redactedTemplate}
                    </pre>
                  </div>
                )}
              </div>
            )}

            {/* Existing saved redacted pattern when editing an account */}
            {smsAnalysis === null && existingProfile !== null && (
              <div className="space-y-1.5 rounded-lg border bm-border bm-surface-muted p-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium bm-text">
                    الگوی ذخیره‌شده فعلی · {CONFIDENCE_LABEL_FA[existingProfile.confidence]}
                  </span>
                  <button
                    type="button"
                    onClick={() => setExistingProfile(null)}
                    className="text-[11px] bm-negative-text hover:underline"
                  >
                    حذف الگو
                  </button>
                </div>
                <pre
                  dir="auto"
                  className="overflow-x-auto whitespace-pre-wrap font-mono text-[11px] leading-5 bm-text-muted"
                >
                  {existingProfile.redactedTemplate}
                </pre>
              </div>
            )}

            {/* Optional Manual Field Mapping Fallback */}
            {showManualMapping && (
              <div className="grid grid-cols-1 gap-3 border-t bm-border pt-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-medium bm-text-muted">
                    برچسب مبلغ
                  </label>
                  <input
                    type="text"
                    value={mapAmountLabel}
                    onChange={(e) => setMapAmountLabel(e.target.value)}
                    placeholder="مبلغ"
                    className="w-full rounded-lg border bm-input px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium bm-text-muted">
                    برچسب مانده
                  </label>
                  <input
                    type="text"
                    value={mapBalanceLabel}
                    onChange={(e) => setMapBalanceLabel(e.target.value)}
                    placeholder="مانده"
                    className="w-full rounded-lg border bm-input px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium bm-text-muted">
                    برچسب کد پیگیری
                  </label>
                  <input
                    type="text"
                    value={mapReferenceLabel}
                    onChange={(e) => setMapReferenceLabel(e.target.value)}
                    placeholder="پیگیری"
                    className="w-full rounded-lg border bm-input px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="sm:col-span-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium bm-text-muted">
                      کلیدواژه‌های واریز (با کاما)
                    </label>
                    <input
                      type="text"
                      value={mapIncomeKeywords}
                      onChange={(e) => setMapIncomeKeywords(e.target.value)}
                      className="w-full rounded-lg border bm-input px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium bm-text-muted">
                      کلیدواژه‌های برداشت (با کاما)
                    </label>
                    <input
                      type="text"
                      value={mapExpenseKeywords}
                      onChange={(e) => setMapExpenseKeywords(e.target.value)}
                      className="w-full rounded-lg border bm-input px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Core Account Fields */}
          <div>
            <div className="mb-1 flex items-center gap-1.5">
              <label className="text-xs font-medium bm-text-muted">عنوان حساب</label>
              <HelpTip fieldKey="acc.title" />
            </div>
            <input
              type="text"
              required
              value={accTitle}
              onChange={(e) => setAccTitle(e.target.value)}
              placeholder="مثال: حساب جاری اصلی"
              className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text-muted">نوع حساب</label>
                <HelpTip fieldKey="acc.type" />
              </div>
              <select
                value={accType}
                onChange={(e) => setAccType(e.target.value as AccountType)}
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
              >
                <option value="CHECKING">جاری</option>
                <option value="SAVINGS">پس‌انداز</option>
                <option value="DEPOSIT">سپرده</option>
                <option value="LOAN">وام</option>
                <option value="WALLET">کیف پول</option>
                <option value="OTHER">سایر</option>
              </select>
            </div>
            <div>
              <div className="mb-1 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text-muted">واحد پول پیش‌فرض</label>
                <HelpTip fieldKey="acc.currency" />
              </div>
              <select
                value={accCurrency}
                disabled={editingAccount !== null}
                onChange={(e) => setAccCurrency(e.target.value as CurrencyCode)}
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm disabled:opacity-60"
              >
                <option value="IRR">ریال (IRR)</option>
                <option value="IRT">تومان (IRT)</option>
              </select>
            </div>
          </div>
          <div>
            <div className="mb-1 flex items-center gap-1.5">
              <label className="text-xs font-medium bm-text-muted">
                شناسه یا کارت ماسک‌شده (اختیاری)
              </label>
              <HelpTip fieldKey="acc.maskedCard" />
            </div>
            <input
              type="text"
              value={accMaskedCard}
              onChange={(e) => setAccMaskedCard(e.target.value)}
              placeholder="6037-****-****-1234"
              className="w-full rounded-lg border bm-input px-3 py-2 font-mono text-sm"
              dir="ltr"
            />
          </div>
          {accError && (
            <p className="rounded-lg border bm-negative-soft px-3 py-2 text-xs">
              {accError}
            </p>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={closeAccountModal}
              className="rounded-lg border bm-btn-secondary px-4 py-2 text-sm"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bm-primary-btn px-4 py-2 text-sm font-medium disabled:opacity-60"
            >
              {editingAccount !== null ? 'ذخیره تغییرات' : 'ایجاد حساب'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
