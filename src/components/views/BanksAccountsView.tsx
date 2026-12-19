import { useState, type FormEvent } from 'react';
import { Building2, Plus } from 'lucide-react';
import type { Account, AccountType, CurrencyCode } from '@bank-manager/types';
import { useBankManager } from '../../context/BankManagerContext';
import { ACCOUNT_TYPE_LABEL_FA, formatDisplayMoneyFromIrr } from '../../utils/format';
import { Modal } from '../ui/Modal';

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

  const handleCreateBank = async (e: FormEvent) => {
    e.preventDefault();
    setBankError(null);
    setBusy(true);
    try {
      const senders = bankSenders
        .split(/[,،\n]/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      await bankAccountService.createBank({
        nameFa: bankNameFa,
        ...(bankCode.trim().length > 0 ? { code: bankCode.trim() } : {}),
        smsSenders: senders,
      });
      await refreshAll();
      setBankNameFa('');
      setBankCode('');
      setBankSenders('');
      setBankModalOpen(false);
      notify('بانک جدید با موفقیت ذخیره شد.');
    } catch (err) {
      setBankError(err instanceof Error ? err.message : 'ثبت بانک ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  const openNewAccount = (bankId: string) => {
    setEditingAccount(null);
    setAccBankId(bankId);
    setAccTitle('');
    setAccType('CHECKING');
    setAccCurrency(settings.displayCurrency);
    setAccMaskedCard('');
    setAccError(null);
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
    setAccountModalOpen(true);
  };

  const handleSaveAccount = async (e: FormEvent) => {
    e.preventDefault();
    setAccError(null);
    setBusy(true);
    try {
      const trimmedMask = accMaskedCard.trim();
      const last4Match = /(\d{4})$/.exec(trimmedMask);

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
        });
        notify('اطلاعات حساب به‌روزرسانی شد.');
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
        });
        notify('حساب جدید ایجاد شد.');
      }
      await refreshAll();
      setAccountModalOpen(false);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight bm-text">بانک‌ها و حساب‌ها</h1>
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
            ابتدا یک بانک ایجاد کنید، سپس حساب‌ها و شناسه‌های ماسک‌شده آن را اضافه نمایید.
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
        onClose={() => setBankModalOpen(false)}
      >
        <form onSubmit={(e) => void handleCreateBank(e)} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium bm-text-muted">نام بانک (فارسی)</label>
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
            <label className="mb-1 block text-xs font-medium bm-text-muted">کد اختصاری (اختیاری)</label>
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
            <label className="mb-1 block text-xs font-medium bm-text-muted">
              سرشماره‌های پیامک بانکی (با کاما جدا کنید)
            </label>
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
              ذخیره بانک
            </button>
          </div>
        </form>
      </Modal>

      {/* Account Modal */}
      <Modal
        open={accountModalOpen}
        title={editingAccount !== null ? 'ویرایش حساب بانکی' : 'افزودن حساب بانکی'}
        subtitle="شماره کارت باید به صورت ماسک‌شده وارد شود (مثال: 6037-****-****-1234)."
        onClose={() => setAccountModalOpen(false)}
      >
        <form onSubmit={(e) => void handleSaveAccount(e)} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium bm-text-muted">عنوان حساب</label>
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
              <label className="mb-1 block text-xs font-medium bm-text-muted">نوع حساب</label>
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
              <label className="mb-1 block text-xs font-medium bm-text-muted">واحد پول پیش‌فرض</label>
              <select
                value={accCurrency}
                disabled={editingAccount !== null}
                onChange={(e) => setAccCurrency(e.target.value as CurrencyCode)}
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
              >
                <option value="IRR">ریال (IRR)</option>
                <option value="IRT">تومان (IRT)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium bm-text-muted">
              شناسه یا کارت ماسک‌شده (اختیاری)
            </label>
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
              onClick={() => setAccountModalOpen(false)}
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
