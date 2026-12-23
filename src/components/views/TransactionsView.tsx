import { useMemo, useState, type FormEvent } from 'react';
import { History, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type {
  CurrencyCode,
  Transaction,
  TransactionAudit,
  TransactionType,
} from '@bank-manager/types';
import { useBankManager } from '../../context/BankManagerContext';
import {
  formatDateForSettings,
  formatDisplayMoneyFromIrr,
  TRANSACTION_SOURCE_LABEL_FA,
  TRANSACTION_TYPE_LABEL_FA,
} from '../../utils/format';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { DateRangePicker } from '../ui/DateRangePicker';
import { HelpTip } from '../ui/HelpTip';
import { Modal } from '../ui/Modal';

type TypeFilter = 'ALL' | TransactionType;

interface TransactionsViewProps {
  readonly newTxOpen: boolean;
  readonly setNewTxOpen: (open: boolean) => void;
  readonly onNavigateBanks: () => void;
}

export function TransactionsView({
  newTxOpen,
  setNewTxOpen,
  onNavigateBanks,
}: TransactionsViewProps) {
  const {
    adapter,
    banks,
    accounts,
    categories,
    transactions,
    settings,
    transactionService,
    refreshAll,
    notify,
  } = useBankManager();

  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [bankFilter, setBankFilter] = useState<string>('ALL');
  const [accountFilter, setAccountFilter] = useState<string>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Create form state
  const [entryMode, setEntryMode] = useState<'SINGLE' | 'TRANSFER'>('SINGLE');
  const [formType, setFormType] = useState<Exclude<TransactionType, 'TRANSFER'>>('EXPENSE');
  const [formAccountId, setFormAccountId] = useState('');
  const [formToAccountId, setFormToAccountId] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formCurrency, setFormCurrency] = useState<CurrencyCode>(settings.displayCurrency);
  const [formDateTime, setFormDateTime] = useState(() => new Date().toISOString().slice(0, 16));
  const [formCategoryId, setFormCategoryId] = useState('');
  const [formReference, setFormReference] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Edit / Delete / Audit state
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [deletingTx, setDeletingTx] = useState<Transaction | null>(null);
  const [auditTx, setAuditTx] = useState<Transaction | null>(null);
  const [auditEntries, setAuditEntries] = useState<readonly TransactionAudit[]>([]);

  const bankNameById = useMemo(() => new Map(banks.map((b) => [b.id, b.nameFa])), [banks]);
  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.nameFa])),
    [categories],
  );

  const filteredTransactions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (typeFilter !== 'ALL' && tx.type !== typeFilter) return false;
      if (accountFilter !== 'ALL' && tx.accountId !== accountFilter) return false;
      if (bankFilter !== 'ALL') {
        const acc = accountById.get(tx.accountId);
        if (acc?.bankId !== bankFilter) return false;
      }
      if (fromDate.length > 0 && tx.transactionAt.slice(0, 10) < fromDate) return false;
      if (toDate.length > 0 && tx.transactionAt.slice(0, 10) > toDate) return false;
      if (query.length > 0) {
        const desc = (tx.description ?? '').toLowerCase();
        const ref = (tx.referenceNumber ?? '').toLowerCase();
        if (!desc.includes(query) && !ref.includes(query)) return false;
      }
      return true;
    });
  }, [accountById, accountFilter, bankFilter, fromDate, searchQuery, toDate, transactions, typeFilter]);

  const activeAccounts = accounts.filter((a) => !a.isDisabled);

  const openCreateModal = () => {
    setEditingTx(null);
    setEntryMode('SINGLE');
    setFormType('EXPENSE');
    setFormAccountId(activeAccounts[0]?.id ?? '');
    setFormToAccountId(activeAccounts[1]?.id ?? '');
    setFormAmount('');
    setFormCurrency(settings.displayCurrency);
    setFormDateTime(new Date().toISOString().slice(0, 16));
    setFormCategoryId('');
    setFormReference('');
    setFormDescription('');
    setFormError(null);
    setNewTxOpen(true);
  };

  const openEditModal = (tx: Transaction) => {
    setEditingTx(tx);
    setEntryMode('SINGLE');
    setFormType(tx.type === 'TRANSFER' ? 'EXPENSE' : tx.type);
    setFormAccountId(tx.accountId);
    setFormAmount(String(tx.amount));
    setFormCurrency(tx.currency);
    setFormDateTime(tx.transactionAt.slice(0, 16));
    setFormCategoryId(tx.categoryId ?? '');
    setFormReference(tx.referenceNumber ?? '');
    setFormDescription(tx.description ?? '');
    setFormError(null);
    setNewTxOpen(true);
  };

  const openAuditModal = async (tx: Transaction) => {
    setAuditTx(tx);
    const list = await adapter.repositories.audits.listByTransaction(tx.id);
    setAuditEntries(list);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const asciiAmount = formAmount
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[,٬\s]/g, '');
    if (!/^\d+$/.test(asciiAmount)) {
      setFormError('مبلغ باید عدد صحیح مثبت باشد (اعداد اعشاری مجاز نیستند).');
      return;
    }
    const parsedAmount = Number(asciiAmount);
    if (!Number.isSafeInteger(parsedAmount) || parsedAmount <= 0) {
      setFormError('مبلغ واردشده خارج از محدوده صحیح مجاز است.');
      return;
    }

    const effectiveAccountId = formAccountId || activeAccounts[0]?.id || '';
    if (effectiveAccountId.length === 0) {
      setFormError('ابتدا باید حداقل یک حساب بانکی ایجاد کنید.');
      return;
    }

    const parsedDate = new Date(formDateTime);
    if (formDateTime.trim().length === 0 || Number.isNaN(parsedDate.getTime())) {
      setFormError('تاریخ و زمان تراکنش نامعتبر است.');
      return;
    }
    const isoTimestamp = parsedDate.toISOString();
    setIsSubmitting(true);

    try {
      if (editingTx !== null) {
        await transactionService.updateTransaction(editingTx.id, {
          type: editingTx.type === 'TRANSFER' ? 'TRANSFER' : formType,
          amount: parsedAmount,
          currency: formCurrency,
          transactionAt: isoTimestamp,
          categoryId: formCategoryId.length > 0 ? formCategoryId : null,
          referenceNumber: formReference.trim().length > 0 ? formReference.trim() : null,
          description: formDescription.trim().length > 0 ? formDescription.trim() : null,
          reason: 'ویرایش دستی توسط کاربر',
        });
        notify('تراکنش ویرایش و در تاریخچه ممیزی ثبت شد.');
      } else if (entryMode === 'TRANSFER') {
        await transactionService.createInternalTransfer({
          fromAccountId: effectiveAccountId,
          toAccountId: formToAccountId,
          amount: parsedAmount,
          currency: formCurrency,
          transactionAt: isoTimestamp,
          ...(formDescription.trim().length > 0 ? { description: formDescription.trim() } : {}),
          ...(formReference.trim().length > 0 ? { referenceNumber: formReference.trim() } : {}),
        });
        notify('انتقال داخلی دوطرفه ثبت شد (در درآمد/هزینه محاسبه نمی‌شود).');
      } else {
        await transactionService.createTransaction({
          accountId: effectiveAccountId,
          type: formType,
          amount: parsedAmount,
          currency: formCurrency,
          transactionAt: isoTimestamp,
          source: 'MANUAL',
          ...(formCategoryId.length > 0 ? { categoryId: formCategoryId } : {}),
          ...(formReference.trim().length > 0 ? { referenceNumber: formReference.trim() } : {}),
          ...(formDescription.trim().length > 0 ? { description: formDescription.trim() } : {}),
        });
        notify('تراکنش جدید با موفقیت در دیتابیس محلی ذخیره شد.');
      }

      await refreshAll();
      setNewTxOpen(false);
      setEditingTx(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'ثبت تراکنش با خطا مواجه شد.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (deletingTx === null) return;
    setIsSubmitting(true);
    try {
      await transactionService.softDeleteTransaction(deletingTx.id, 'حذف دستی از دفتر کل');
      await refreshAll();
      notify('تراکنش به صورت نرم حذف و در تاریخچه ممیزی ثبت شد.');
      setDeletingTx(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'حذف تراکنش ناموفق بود.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filterTabs: readonly { key: TypeFilter; label: string }[] = [
    { key: 'ALL', label: 'همه' },
    { key: 'INCOME', label: 'درآمد' },
    { key: 'EXPENSE', label: 'هزینه' },
    { key: 'TRANSFER', label: 'انتقال' },
    { key: 'REFUND', label: 'بازگشت وجه' },
    { key: 'FEE', label: 'کارمزد' },
  ];

  const money = (tx: Transaction) =>
    formatDisplayMoneyFromIrr(
      tx.normalizedAmountIrr ?? (tx.currency === 'IRT' ? tx.amount * 10 : tx.amount),
      settings.displayCurrency,
      settings.locale,
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight bm-text">تراکنش‌ها</h1>
            <HelpTip sectionKey="transactions" variant="section" />
          </div>
          <p className="mt-1 text-sm bm-text-muted">
            تمامی ثبت‌ها، ویرایش‌ها و حذف‌های نرم همراه با تاریخچه ممیزی در دیتابیس رمزنگاری‌شده ذخیره می‌شوند.
          </p>
        </div>
        <button
          type="button"
          onClick={activeAccounts.length === 0 ? onNavigateBanks : openCreateModal}
          className="inline-flex items-center gap-2 rounded-lg bm-primary-btn px-4 py-2 text-sm font-medium whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>{activeAccounts.length === 0 ? 'ابتدا حساب بسازید' : 'تراکنش جدید'}</span>
        </button>
      </div>

      {/* Filters Toolbar */}
      <section className="space-y-4 rounded-xl border bm-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bm-seg-track p-1">
            {filterTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setTypeFilter(tab.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  typeFilter === tab.key ? 'bm-seg-active' : 'bm-seg-idle'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex w-full items-center gap-2 sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 bm-text-subtle" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجو در شرح یا شماره پیگیری..."
                className="w-full rounded-lg border bm-input py-2 pr-9 pl-3 text-sm"
              />
            </div>
            <HelpTip fieldKey="tx.search" />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <select
            value={bankFilter}
            onChange={(e) => {
              setBankFilter(e.target.value);
              setAccountFilter('ALL');
            }}
            className="rounded-lg border bm-input px-3 py-2 text-xs"
          >
            <option value="ALL">همه بانک‌ها</option>
            {banks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.nameFa}
              </option>
            ))}
          </select>

          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="rounded-lg border bm-input px-3 py-2 text-xs"
          >
            <option value="ALL">همه حساب‌ها</option>
            {accounts
              .filter((a) => bankFilter === 'ALL' || a.bankId === bankFilter)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
          </select>

          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <DateRangePicker
                fromDate={fromDate}
                toDate={toDate}
                calendarSystem={settings.calendarSystem}
                onChange={({ fromDate: nextFrom, toDate: nextTo }) => {
                  setFromDate(nextFrom);
                  setToDate(nextTo);
                }}
              />
            </div>
            <HelpTip fieldKey="tx.dateRange" />
          </div>
        </div>
      </section>

      {/* Ledger Table */}
      <section className="overflow-hidden rounded-xl border bm-surface">
        {filteredTransactions.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm bm-text-muted">تراکنشی مطابق فیلتر انتخاب‌شده یافت نشد.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-right text-sm">
              <thead className="border-b bm-border bm-surface-muted text-xs font-medium bm-text-muted">
                <tr>
                  <th className="px-5 py-3">شرح / مرجع</th>
                  <th className="px-4 py-3">نوع و منبع</th>
                  <th className="px-4 py-3">بانک / حساب</th>
                  <th className="px-4 py-3">دسته‌بندی</th>
                  <th className="px-4 py-3">تاریخ</th>
                  <th className="px-4 py-3 text-left">مبلغ</th>
                  <th className="px-4 py-3 text-center">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y bm-divider">
                {filteredTransactions.map((tx) => {
                  const account = accountById.get(tx.accountId);
                  const bankName = account !== undefined ? bankNameById.get(account.bankId) : undefined;
                  const isPos = tx.type === 'INCOME' || tx.type === 'REFUND';
                  const isNeg = tx.type === 'EXPENSE' || tx.type === 'FEE';
                  return (
                    <tr key={tx.id} className="bm-hover-row transition-colors">
                      <td className="px-5 py-3">
                        <p className="font-medium bm-text">
                          {tx.description ?? TRANSACTION_TYPE_LABEL_FA[tx.type]}
                        </p>
                        {tx.referenceNumber && (
                          <p className="mt-0.5 font-mono text-xs bm-text-subtle" dir="ltr">
                            {tx.referenceNumber}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs bm-text-muted">
                        {TRANSACTION_TYPE_LABEL_FA[tx.type]} · {TRANSACTION_SOURCE_LABEL_FA[tx.source]}
                      </td>
                      <td className="px-4 py-3 text-xs bm-text-muted">
                        {account?.title ?? '—'}
                        {bankName ? ` · ${bankName}` : ''}
                      </td>
                      <td className="px-4 py-3 text-xs bm-text-muted">
                        {tx.categoryId !== undefined
                          ? (categoryNameById.get(tx.categoryId) ?? '—')
                          : 'دسته‌بندی‌نشده'}
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums bm-text-muted whitespace-nowrap">
                        {formatDateForSettings(tx.transactionAt, settings.calendarSystem)}
                      </td>
                      <td
                        className={`px-4 py-3 text-left text-sm font-medium tabular-nums whitespace-nowrap ${
                          isPos ? 'bm-positive-text' : isNeg ? 'bm-negative-text' : 'bm-text-muted'
                        }`}
                      >
                        {isPos ? '+ ' : isNeg ? '− ' : ''}
                        {money(tx)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => void openAuditModal(tx)}
                            aria-label="تاریخچه ممیزی"
                            className="rounded-md p-1.5 bm-text-subtle hover:bg-[var(--bm-surface-muted)] hover:text-[var(--bm-text)]"
                          >
                            <History className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(tx)}
                            aria-label="ویرایش تراکنش"
                            className="rounded-md p-1.5 bm-text-subtle hover:bg-[var(--bm-surface-muted)] hover:text-[var(--bm-text)]"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingTx(tx)}
                            aria-label="حذف تراکنش"
                            className="rounded-md p-1.5 bm-text-subtle hover:bg-[var(--bm-negative-soft)] hover:text-[var(--bm-negative)]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Create / Edit Modal */}
      <Modal
        open={newTxOpen}
        title={editingTx !== null ? 'ویرایش تراکنش' : 'ثبت تراکنش جدید'}
        subtitle="مبلغ باید عدد صحیح بدون اعشار باشد."
        onClose={() => {
          setNewTxOpen(false);
          setEditingTx(null);
        }}
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {editingTx === null && (
            <div className="flex items-center gap-2">
              <div className="flex flex-1 gap-1 rounded-lg bm-seg-track p-1">
                <button
                  type="button"
                  onClick={() => setEntryMode('SINGLE')}
                  className={`flex-1 rounded-md py-1.5 text-xs font-medium ${
                    entryMode === 'SINGLE' ? 'bm-seg-active' : 'bm-seg-idle'
                  }`}
                >
                  تراکنش عادی
                </button>
                <button
                  type="button"
                  onClick={() => setEntryMode('TRANSFER')}
                  className={`flex-1 rounded-md py-1.5 text-xs font-medium ${
                    entryMode === 'TRANSFER' ? 'bm-seg-active' : 'bm-seg-idle'
                  }`}
                >
                  انتقال بین‌حسابی
                </button>
              </div>
              <HelpTip fieldKey="tx.mode" />
            </div>
          )}

          {entryMode === 'SINGLE' && editingTx?.type !== 'TRANSFER' && (
            <div>
              <div className="mb-1 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text-muted">نوع تراکنش</label>
                <HelpTip fieldKey="tx.type" />
              </div>
              <select
                value={formType}
                onChange={(e) => setFormType(e.target.value as Exclude<TransactionType, 'TRANSFER'>)}
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
              >
                <option value="EXPENSE">هزینه</option>
                <option value="INCOME">درآمد</option>
                <option value="REFUND">بازگشت وجه</option>
                <option value="FEE">کارمزد</option>
              </select>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text-muted">
                  {entryMode === 'TRANSFER' ? 'حساب مبدا' : 'حساب بانکی'}
                </label>
                <HelpTip fieldKey="tx.account" />
              </div>
              <select
                value={formAccountId || activeAccounts[0]?.id || ''}
                onChange={(e) => setFormAccountId(e.target.value)}
                disabled={editingTx !== null}
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
              >
                {activeAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}
                  </option>
                ))}
              </select>
            </div>

            {entryMode === 'TRANSFER' ? (
              <div>
                <div className="mb-1 flex items-center gap-1.5">
                  <label className="text-xs font-medium bm-text-muted">حساب مقصد</label>
                  <HelpTip fieldKey="tx.toAccount" />
                </div>
                <select
                  value={formToAccountId}
                  onChange={(e) => setFormToAccountId(e.target.value)}
                  className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
                >
                  <option value="">انتخاب کنید...</option>
                  {activeAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <div className="mb-1 flex items-center gap-1.5">
                  <label className="text-xs font-medium bm-text-muted">دسته‌بندی</label>
                  <HelpTip fieldKey="tx.category" />
                </div>
                <select
                  value={formCategoryId}
                  onChange={(e) => setFormCategoryId(e.target.value)}
                  className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
                >
                  <option value="">دسته‌بندی‌نشده</option>
                  {categories
                    .filter((c) => c.kind === (editingTx?.type === 'TRANSFER' ? 'TRANSFER' : formType))
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nameFa}
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <div className="mb-1 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text-muted">مبلغ (عدد صحیح)</label>
                <HelpTip fieldKey="tx.amount" />
              </div>
              <input
                type="text"
                inputMode="numeric"
                value={formAmount}
                onChange={(e) => setFormAmount(e.target.value)}
                placeholder="مثال: 250000"
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <div className="mb-1 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text-muted">واحد پول</label>
                <HelpTip fieldKey="tx.currency" />
              </div>
              <select
                value={formCurrency}
                onChange={(e) => setFormCurrency(e.target.value as CurrencyCode)}
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
              >
                <option value="IRR">ریال (IRR)</option>
                <option value="IRT">تومان (IRT)</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text-muted">تاریخ و زمان</label>
                <HelpTip fieldKey="tx.datetime" />
              </div>
              <input
                type="datetime-local"
                value={formDateTime}
                onChange={(e) => setFormDateTime(e.target.value)}
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
                dir="ltr"
              />
            </div>
            <div>
              <div className="mb-1 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text-muted">شماره پیگیری (اختیاری)</label>
                <HelpTip fieldKey="tx.reference" />
              </div>
              <input
                type="text"
                value={formReference}
                onChange={(e) => setFormReference(e.target.value)}
                placeholder="TRK-..."
                className="w-full rounded-lg border bm-input px-3 py-2 font-mono text-sm"
                dir="ltr"
              />
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center gap-1.5">
              <label className="text-xs font-medium bm-text-muted">توضیحات (رمزنگاری‌شده در دستگاه)</label>
              <HelpTip fieldKey="tx.description" />
            </div>
            <input
              type="text"
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder="شرح کوتاه تراکنش"
              className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
            />
          </div>

          {formError && (
            <p className="rounded-lg border bm-negative-soft px-3 py-2 text-xs">
              {formError}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setNewTxOpen(false);
                setEditingTx(null);
              }}
              className="rounded-lg border bm-btn-secondary px-4 py-2 text-sm font-medium"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bm-primary-btn px-4 py-2 text-sm font-medium disabled:opacity-60"
            >
              {isSubmitting ? 'در حال ذخیره...' : editingTx !== null ? 'ذخیره تغییرات' : 'ثبت تراکنش'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Soft Delete Confirmation */}
      <ConfirmDialog
        open={deletingTx !== null}
        title="حذف تراکنش"
        description="آیا از حذف این تراکنش مطمئن هستید؟ رکورد به صورت نرم حذف می‌شود و تاریخچه ممیزی آن حفظ خواهد شد تا در پردازش مجدد پیامک‌ها دوباره ظاهر نشود."
        confirmLabel="حذف تراکنش"
        busy={isSubmitting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeletingTx(null)}
      />

      {/* Audit History Inspector */}
      <Modal
        open={auditTx !== null}
        title="تاریخچه ممیزی تراکنش"
        subtitle={auditTx?.description ?? auditTx?.id}
        onClose={() => {
          setAuditTx(null);
          setAuditEntries([]);
        }}
      >
        {auditEntries.length === 0 ? (
          <p className="text-sm bm-text-muted">رکورد ممیزی ثبت نشده است.</p>
        ) : (
          <div className="divide-y bm-divider">
            {auditEntries.map((entry) => (
              <div key={entry.id} className="py-3 text-sm">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold bm-text">
                    {entry.action} · {entry.actor}
                  </span>
                  <span className="tabular-nums bm-text-muted">
                    {formatDateForSettings(entry.occurredAt, settings.calendarSystem)}
                  </span>
                </div>
                <p className="mt-1 text-xs bm-text-muted">
                  فیلدهای تغییریافته: {entry.changedFields.join('، ')}
                </p>
                {entry.reason && <p className="mt-0.5 text-xs bm-text-subtle">{entry.reason}</p>}
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
