import { useMemo, useState, type FormEvent } from 'react';
import {
  Bell,
  BellRing,
  CalendarClock,
  Check,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  SkipForward,
  Trash2,
} from 'lucide-react';
import type {
  CurrencyCode,
  RecurrenceFrequency,
  RecurringDueState,
  RecurringTransaction,
  RecurringTransactionType,
} from '@bank-manager/types';
import { evaluateRecurringStatus } from '@bank-manager/core';
import { useBankManager } from '../../context/BankManagerContext';
import {
  formatDateOnlyForSettings,
  formatDisplayMoneyFromIrr,
  formatRelativeDaysFa,
  parseLocalizedPositiveInt,
  RECURRENCE_FREQUENCY_LABEL_FA,
  RECURRING_DUE_STATE_LABEL_FA,
  TRANSACTION_TYPE_LABEL_FA,
} from '../../utils/format';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { HelpTip } from '../ui/HelpTip';
import { Modal } from '../ui/Modal';

type FilterTab = 'ALL' | 'REMINDERS' | 'ACTIVE' | 'PAUSED';

interface RecurringTransactionsViewProps {
  readonly onNavigateBanks: () => void;
}

const REMINDER_DAY_OPTIONS = [0, 1, 2, 3, 5, 7, 14] as const;

function todayDateInput(): string {
  return new Date().toISOString().slice(0, 10);
}

function dateInputToIso(dateStr: string): string {
  return `${dateStr}T09:00:00.000Z`;
}

function stateBadgeClass(state: RecurringDueState): string {
  switch (state) {
    case 'OVERDUE':
      return 'bm-negative-soft border';
    case 'DUE_TODAY':
    case 'UPCOMING':
      return 'bm-warning-banner border';
    case 'SCHEDULED':
      return 'bm-positive-soft border';
    case 'PAUSED':
    case 'COMPLETED':
    default:
      return 'bm-surface-muted bm-text-muted border bm-border';
  }
}

export function RecurringTransactionsView({ onNavigateBanks }: RecurringTransactionsViewProps) {
  const {
    accounts,
    banks,
    categories,
    recurringRules,
    recurringSummary,
    recurringService,
    settings,
    refreshAll,
    notify,
  } = useBankManager();

  const [filterTab, setFilterTab] = useState<FilterTab>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<RecurringTransaction | null>(null);
  const [deletingRule, setDeletingRule] = useState<RecurringTransaction | null>(null);
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);

  // Notification permission state (read directly from browser API — never stored in localStorage)
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(
    () => {
      if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
      return Notification.permission;
    },
  );

  // Form state
  const [formTitle, setFormTitle] = useState('');
  const [formType, setFormType] = useState<RecurringTransactionType>('EXPENSE');
  const [formAccountId, setFormAccountId] = useState('');
  const [formCategoryId, setFormCategoryId] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formCurrency, setFormCurrency] = useState<CurrencyCode>(settings.displayCurrency);
  const [formFrequency, setFormFrequency] = useState<RecurrenceFrequency>('MONTHLY');
  const [formStartDate, setFormStartDate] = useState(todayDateInput);
  const [formNextDueDate, setFormNextDueDate] = useState(todayDateInput);
  const [formEndDate, setFormEndDate] = useState('');
  const [formReminderDays, setFormReminderDays] = useState<number>(3);
  const [formAutoRecord, setFormAutoRecord] = useState(false);
  const [formDescription, setFormDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const activeAccounts = useMemo(() => accounts.filter((a) => !a.isDisabled), [accounts]);
  const bankNameById = useMemo(() => new Map(banks.map((b) => [b.id, b.nameFa])), [banks]);
  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.nameFa])),
    [categories],
  );

  const nowIso = new Date().toISOString();

  const decoratedRules = useMemo(() => {
    return recurringRules.map((rule) => ({
      rule,
      status: evaluateRecurringStatus(rule, nowIso),
    }));
  }, [nowIso, recurringRules]);

  const reminderItems = useMemo(
    () => decoratedRules.filter((item) => item.status.needsReminder),
    [decoratedRules],
  );

  const filteredItems = useMemo(() => {
    switch (filterTab) {
      case 'REMINDERS':
        return decoratedRules.filter((i) => i.status.needsReminder);
      case 'ACTIVE':
        return decoratedRules.filter((i) => i.rule.isActive && i.status.state !== 'COMPLETED');
      case 'PAUSED':
        return decoratedRules.filter((i) => !i.rule.isActive || i.status.state === 'COMPLETED');
      case 'ALL':
      default:
        return decoratedRules;
    }
  }, [decoratedRules, filterTab]);

  const money = (amountIrr: number) =>
    formatDisplayMoneyFromIrr(amountIrr, settings.displayCurrency, settings.locale);

  const openCreateModal = () => {
    const today = todayDateInput();
    setEditingRule(null);
    setFormTitle('');
    setFormType('EXPENSE');
    setFormAccountId(activeAccounts[0]?.id ?? '');
    setFormCategoryId('');
    setFormAmount('');
    setFormCurrency(settings.displayCurrency);
    setFormFrequency('MONTHLY');
    setFormStartDate(today);
    setFormNextDueDate(today);
    setFormEndDate('');
    setFormReminderDays(3);
    setFormAutoRecord(false);
    setFormDescription('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (rule: RecurringTransaction) => {
    setEditingRule(rule);
    setFormTitle(rule.title);
    setFormType(rule.type);
    setFormAccountId(rule.accountId);
    setFormCategoryId(rule.categoryId ?? '');
    setFormAmount(String(rule.amount));
    setFormCurrency(rule.currency);
    setFormFrequency(rule.frequency);
    setFormStartDate(rule.startDate.slice(0, 10));
    setFormNextDueDate(rule.nextDueAt.slice(0, 10));
    setFormEndDate(rule.endDate ? rule.endDate.slice(0, 10) : '');
    setFormReminderDays(rule.reminderDaysBefore);
    setFormAutoRecord(rule.autoRecord);
    setFormDescription(rule.description ?? '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedTitle = formTitle.trim();
    if (trimmedTitle.length === 0) {
      setFormError('عنوان تراکنش دوره‌ای را وارد کنید.');
      return;
    }
    if (formAccountId.length === 0) {
      setFormError('یک حساب بانکی انتخاب کنید.');
      return;
    }
    const parsedAmount = parseLocalizedPositiveInt(formAmount);
    if (parsedAmount === null) {
      setFormError('مبلغ باید یک عدد صحیح مثبت باشد (اعشار مجاز نیست).');
      return;
    }
    if (formStartDate.length === 0) {
      setFormError('تاریخ شروع را مشخص کنید.');
      return;
    }
    if (formEndDate.length > 0 && formEndDate < formStartDate) {
      setFormError('تاریخ پایان نمی‌تواند قبل از تاریخ شروع باشد.');
      return;
    }

    setIsSubmitting(true);
    try {
      const startIso = dateInputToIso(formStartDate);
      const endIso = formEndDate.length > 0 ? dateInputToIso(formEndDate) : undefined;
      if (editingRule === null) {
        const created = await recurringService.createRule({
          title: trimmedTitle,
          accountId: formAccountId,
          type: formType,
          amount: parsedAmount,
          currency: formCurrency,
          frequency: formFrequency,
          startDate: startIso,
          reminderDaysBefore: formReminderDays,
          autoRecord: formAutoRecord,
          ...(formCategoryId.length > 0 ? { categoryId: formCategoryId } : {}),
          ...(formDescription.trim().length > 0 ? { description: formDescription.trim() } : {}),
          ...(endIso !== undefined ? { endDate: endIso } : {}),
        });
        if (created.autoRecord) {
          await recurringService.processAutoRecordRules();
        }
        notify(`زمان‌بندی «${trimmedTitle}» ثبت شد.`);
      } else {
        await recurringService.updateRule(editingRule.id, {
          title: trimmedTitle,
          accountId: formAccountId,
          type: formType,
          amount: parsedAmount,
          currency: formCurrency,
          frequency: formFrequency,
          startDate: startIso,
          nextDueAt: formNextDueDate.length > 0 ? dateInputToIso(formNextDueDate) : editingRule.nextDueAt,
          endDate: endIso ?? null,
          categoryId: formCategoryId.length > 0 ? formCategoryId : null,
          description: formDescription.trim().length > 0 ? formDescription.trim() : null,
          reminderDaysBefore: formReminderDays,
          autoRecord: formAutoRecord,
        });
        notify(`زمان‌بندی «${trimmedTitle}» به‌روزرسانی شد.`);
      }
      await refreshAll();
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'خطا در ذخیره‌سازی زمان‌بندی.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRecordNow = async (rule: RecurringTransaction) => {
    setBusyRuleId(rule.id);
    try {
      const result = await recurringService.recordOccurrence(rule.id);
      await refreshAll();
      if (result.transaction !== null) {
        notify(`تراکنش «${rule.title}» در دفتر کل ثبت شد و نوبت بعدی زمان‌بندی شد.`);
      } else {
        notify(`این نوبت قبلاً ثبت شده بود؛ سررسید بعدی به‌روزرسانی شد.`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در ثبت تراکنش دوره‌ای.', 'error');
    } finally {
      setBusyRuleId(null);
    }
  };

  const handleSkip = async (rule: RecurringTransaction) => {
    setBusyRuleId(rule.id);
    try {
      await recurringService.skipOccurrence(rule.id);
      await refreshAll();
      notify(`نوبت جاری «${rule.title}» رد شد.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در رد کردن نوبت.', 'error');
    } finally {
      setBusyRuleId(null);
    }
  };

  const handleToggleActive = async (rule: RecurringTransaction) => {
    setBusyRuleId(rule.id);
    try {
      const updated = await recurringService.toggleActive(rule.id);
      await refreshAll();
      notify(updated.isActive ? `«${rule.title}» دوباره فعال شد.` : `«${rule.title}» متوقف شد.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در تغییر وضعیت.', 'error');
    } finally {
      setBusyRuleId(null);
    }
  };

  const handleDelete = async () => {
    if (deletingRule === null) return;
    try {
      await recurringService.softDeleteRule(deletingRule.id);
      await refreshAll();
      notify(`زمان‌بندی «${deletingRule.title}» حذف شد.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در حذف زمان‌بندی.', 'error');
    } finally {
      setDeletingRule(null);
    }
  };

  const handleEnableNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      notify('مرورگر شما از اعلان محلی پشتیبانی نمی‌کند.', 'error');
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setNotifPermission(permission);
      if (permission === 'granted') {
        notify('اعلان‌های محلی یادآور فعال شدند.');
      } else {
        notify('مجوز نمایش اعلان داده نشد؛ یادآورها داخل برنامه نمایش داده می‌شوند.');
      }
    } catch {
      notify('خطا در درخواست مجوز اعلان.', 'error');
    }
  };

  const matchingCategories = useMemo(
    () => categories.filter((c) => c.kind === formType),
    [categories, formType],
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight bm-text">تراکنش‌های دوره‌ای و یادآورها</h1>
            <HelpTip sectionKey="recurring" variant="section" />
          </div>
          <p className="mt-1 text-sm bm-text-muted">
            قبض‌ها، اقساط، حقوق و اشتراک‌ها را به‌صورت هفتگی، ماهانه یا سالانه زمان‌بندی کنید. همه چیز کاملاً محلی روی دستگاه ذخیره می‌شود.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {notifPermission !== 'unsupported' && notifPermission !== 'granted' && (
            <button
              type="button"
              onClick={() => void handleEnableNotifications()}
              className="inline-flex items-center gap-1.5 rounded-lg border bm-btn-secondary px-3 py-2 text-xs font-medium whitespace-nowrap"
            >
              <Bell className="h-3.5 w-3.5 bm-accent-text" />
              <span>فعال‌سازی اعلان مرورگر</span>
            </button>
          )}
          {notifPermission === 'granted' && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border bm-positive-soft px-3 py-2 text-xs font-medium whitespace-nowrap">
              <BellRing className="h-3.5 w-3.5" />
              <span>اعلان محلی فعال</span>
            </span>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            disabled={activeAccounts.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bm-primary-btn px-4 py-2 text-xs font-medium whitespace-nowrap disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>زمان‌بندی جدید</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <section className="grid grid-cols-1 divide-y divide-[var(--bm-border)] overflow-hidden rounded-xl border bm-surface sm:grid-cols-3 sm:divide-x sm:divide-x-reverse sm:divide-y-0">
        <div className="p-5">
          <p className="text-xs bm-text-muted">قوانین فعال</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums bm-text">
            {recurringSummary.activeRuleCount.toLocaleString('fa-IR')}
          </p>
          <p className="mt-1 text-xs bm-text-subtle">
            مجموع کل: {recurringRules.length.toLocaleString('fa-IR')} مورد
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs bm-text-muted">یادآورهای فعال و سررسید</p>
          <p
            className={`mt-2 text-2xl font-semibold tabular-nums ${
              recurringSummary.dueNowCount > 0 ? 'bm-warning-text' : 'bm-text'
            }`}
          >
            {recurringSummary.reminderCount.toLocaleString('fa-IR')}
          </p>
          <p className="mt-1 text-xs bm-text-subtle">
            قابل ثبت همین حالا: {recurringSummary.dueNowCount.toLocaleString('fa-IR')} مورد
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs bm-text-muted">برآورد خروجی ماهانه ثابت</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums bm-negative-text">
            {money(recurringSummary.monthlyOutflowIrr)}
          </p>
          <p className="mt-1 text-xs bm-text-subtle">
            ورودی ماهانه برآوردی:{' '}
            <span className="tabular-nums bm-positive-text">
              {money(recurringSummary.monthlyInflowIrr)}
            </span>
          </p>
        </div>
      </section>

      {/* No account empty banner */}
      {activeAccounts.length === 0 && (
        <section className="flex flex-col items-start justify-between gap-4 rounded-xl border bm-warning-banner px-5 py-4 sm:flex-row sm:items-center">
          <p className="text-sm">
            برای ساخت تراکنش دوره‌ای، ابتدا حداقل یک بانک و حساب فعال تعریف کنید.
          </p>
          <button
            type="button"
            onClick={onNavigateBanks}
            className="rounded-lg border bm-btn-secondary px-3.5 py-2 text-xs font-medium whitespace-nowrap"
          >
            مدیریت بانک‌ها و حساب‌ها
          </button>
        </section>
      )}

      {/* Automated Reminders Queue */}
      {reminderItems.length > 0 && (
        <section className="overflow-hidden rounded-xl border bm-surface">
          <div className="flex items-center justify-between border-b bm-border px-5 py-3.5">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 bm-warning-text" />
              <h2 className="text-sm font-semibold bm-text">یادآورهای نیازمند بررسی</h2>
            </div>
            <span className="text-xs bm-text-muted">
              {reminderItems.length.toLocaleString('fa-IR')} مورد
            </span>
          </div>
          <div className="divide-y bm-divider">
            {reminderItems.map(({ rule, status }) => {
              const amtIrr =
                rule.normalizedAmountIrr ?? (rule.currency === 'IRT' ? rule.amount * 10 : rule.amount);
              const isBusy = busyRuleId === rule.id;
              return (
                <div
                  key={`rem-${rule.id}`}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium bm-text">{rule.title}</span>
                      <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${stateBadgeClass(status.state)}`}>
                        {RECURRING_DUE_STATE_LABEL_FA[status.state]}
                      </span>
                    </div>
                    <p className="text-xs bm-text-muted">
                      سررسید:{' '}
                      <span className="tabular-nums">
                        {formatDateOnlyForSettings(rule.nextDueAt, settings.calendarSystem)}
                      </span>
                      {' · '}
                      {formatRelativeDaysFa(status.daysUntilDue)}
                      {' · '}
                      <span className="tabular-nums font-medium bm-text">{money(amtIrr)}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRecordNow(rule)}
                      className="inline-flex items-center gap-1.5 rounded-lg bm-primary-btn px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>ثبت در دفتر کل</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSkip(rule)}
                      className="inline-flex items-center gap-1 rounded-lg border bm-btn-secondary px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                    >
                      <SkipForward className="h-3.5 w-3.5" />
                      <span>رد نوبت</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border bm-seg-track p-1">
          {(
            [
              { key: 'ALL', label: 'همه' },
              { key: 'REMINDERS', label: 'یادآورها' },
              { key: 'ACTIVE', label: 'فعال' },
              { key: 'PAUSED', label: 'متوقف / پایان' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilterTab(tab.key)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                filterTab === tab.key ? 'bm-seg-active' : 'bm-seg-idle'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Rules List */}
      <section className="overflow-hidden rounded-xl border bm-surface">
        {filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
            <Repeat className="h-8 w-8 bm-text-subtle" />
            <div className="space-y-1">
              <p className="text-sm font-medium bm-text">
                {recurringRules.length === 0
                  ? 'هنوز تراکنش دوره‌ای ثبت نشده است'
                  : 'موردی با این فیلتر پیدا نشد'}
              </p>
              <p className="text-xs bm-text-muted">
                {recurringRules.length === 0
                  ? 'مثلاً اجاره، حقوق، قسط وام یا اشتراک‌ها را اضافه کنید تا قبل از سررسید یادآوری شوید.'
                  : 'فیلتر دیگری را انتخاب کنید یا زمان‌بندی جدید بسازید.'}
              </p>
            </div>
            {recurringRules.length === 0 && activeAccounts.length > 0 && (
              <button
                type="button"
                onClick={openCreateModal}
                className="mt-1 inline-flex items-center gap-1.5 rounded-lg bm-primary-btn px-4 py-2 text-xs font-medium"
              >
                <Plus className="h-4 w-4" />
                <span>افزودن اولین زمان‌بندی</span>
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y bm-divider">
            {filteredItems.map(({ rule, status }) => {
              const account = accountById.get(rule.accountId);
              const bankName = account ? (bankNameById.get(account.bankId) ?? 'بانک') : 'بانک';
              const categoryName = rule.categoryId
                ? (categoryNameById.get(rule.categoryId) ?? 'حذف‌شده')
                : null;
              const amtIrr =
                rule.normalizedAmountIrr ?? (rule.currency === 'IRT' ? rule.amount * 10 : rule.amount);
              const isPositive = rule.type === 'INCOME' || rule.type === 'REFUND';
              const isBusy = busyRuleId === rule.id;

              return (
                <article
                  key={rule.id}
                  className="bm-hover-row flex flex-col gap-4 px-5 py-4 transition-colors lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold bm-text">{rule.title}</h3>
                      <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${stateBadgeClass(status.state)}`}>
                        {RECURRING_DUE_STATE_LABEL_FA[status.state]}
                      </span>
                      <span className="rounded-md border bm-border bm-surface-muted px-2 py-0.5 text-[11px] bm-text-muted">
                        {RECURRENCE_FREQUENCY_LABEL_FA[rule.frequency]}
                      </span>
                      {rule.autoRecord && rule.isActive && status.state !== 'COMPLETED' && (
                        <span className="rounded-md border bm-border px-2 py-0.5 text-[11px] bm-accent-text">
                          ثبت خودکار
                        </span>
                      )}
                    </div>

                    <p className="text-xs leading-5 bm-text-muted">
                      {TRANSACTION_TYPE_LABEL_FA[rule.type]}
                      {' · '}
                      {account?.title ?? 'حساب حذف‌شده'} ({bankName})
                      {categoryName !== null ? ` · ${categoryName}` : ''}
                    </p>

                    <p className="text-xs bm-text-subtle">
                      نوبت بعدی:{' '}
                      <span className="tabular-nums bm-text-muted">
                        {formatDateOnlyForSettings(rule.nextDueAt, settings.calendarSystem)}
                      </span>
                      {status.state !== 'COMPLETED' && status.state !== 'PAUSED'
                        ? ` (${formatRelativeDaysFa(status.daysUntilDue)})`
                        : ''}
                      {' · '}
                      یادآوری: {rule.reminderDaysBefore === 0 ? 'روز سررسید' : `${rule.reminderDaysBefore.toLocaleString('fa-IR')} روز قبل`}
                      {' · '}
                      ثبت‌شده: {rule.occurrenceCount.toLocaleString('fa-IR')} نوبت
                    </p>

                    {rule.description && (
                      <p className="text-xs bm-text-subtle truncate max-w-xl">{rule.description}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 lg:flex-col lg:items-end lg:justify-center shrink-0">
                    <p
                      className={`text-base font-semibold tabular-nums ${
                        isPositive ? 'bm-positive-text' : 'bm-negative-text'
                      }`}
                    >
                      {isPositive ? '+ ' : '− '}
                      {money(amtIrr)}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {status.state !== 'COMPLETED' && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRecordNow(rule)}
                            title="ثبت همین نوبت در دفتر کل"
                            className="inline-flex items-center gap-1 rounded-md border bm-btn-secondary px-2.5 py-1.5 text-[11px] font-medium disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5 bm-positive-text" />
                            <span>ثبت</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSkip(rule)}
                            title="رد کردن این نوبت"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border bm-btn-secondary disabled:opacity-50"
                          >
                            <SkipForward className="h-3.5 w-3.5 bm-text-muted" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleActive(rule)}
                            title={rule.isActive ? 'توقف موقت' : 'ادامه'}
                            aria-label={rule.isActive ? 'توقف موقت' : 'فعال‌سازی مجدد'}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border bm-btn-secondary disabled:opacity-50"
                          >
                            {rule.isActive ? (
                              <Pause className="h-3.5 w-3.5 bm-text-muted" />
                            ) : (
                              <Play className="h-3.5 w-3.5 bm-positive-text" />
                            )}
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditModal(rule)}
                        title="ویرایش"
                        aria-label="ویرایش زمان‌بندی"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md border bm-btn-secondary"
                      >
                        <Pencil className="h-3.5 w-3.5 bm-text-muted" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingRule(rule)}
                        title="حذف"
                        aria-label="حذف زمان‌بندی"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md border bm-btn-secondary hover:bm-negative-text"
                      >
                        <Trash2 className="h-3.5 w-3.5 bm-negative-text" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingRule ? 'ویرایش تراکنش دوره‌ای' : 'ایجاد تراکنش دوره‌ای جدید'}
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {formError !== null && (
            <div className="rounded-lg border bm-negative-soft px-3.5 py-2.5 text-xs">
              {formError}
            </div>
          )}

          <div>
            <div className="mb-1.5 flex items-center gap-1.5">
              <label className="text-xs font-medium bm-text">عنوان</label>
              <HelpTip fieldKey="rec.title" />
            </div>
            <input
              type="text"
              required
              maxLength={100}
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="مثال: اجاره منزل، حقوق ماهانه، اشتراک اینترنت"
              className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text">نوع تراکنش</label>
                <HelpTip fieldKey="rec.type" />
              </div>
              <select
                value={formType}
                onChange={(e) => {
                  setFormType(e.target.value as RecurringTransactionType);
                  setFormCategoryId('');
                }}
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
              >
                <option value="EXPENSE">هزینه</option>
                <option value="INCOME">درآمد</option>
                <option value="FEE">کارمزد</option>
                <option value="REFUND">بازگشت وجه</option>
              </select>
            </div>
            <div>
              <div className="mb-1.5 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text">دوره تکرار</label>
                <HelpTip fieldKey="rec.frequency" />
              </div>
              <select
                value={formFrequency}
                onChange={(e) => setFormFrequency(e.target.value as RecurrenceFrequency)}
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
              >
                <option value="WEEKLY">هفتگی</option>
                <option value="MONTHLY">ماهانه</option>
                <option value="YEARLY">سالانه</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <div className="mb-1.5 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text">مبلغ</label>
                <HelpTip fieldKey="rec.amount" />
              </div>
              <input
                type="text"
                inputMode="numeric"
                required
                value={formAmount}
                onChange={(e) => setFormAmount(e.target.value)}
                placeholder="مثال: 15000000"
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <div className="mb-1.5 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text">واحد</label>
                <HelpTip fieldKey="rec.currency" />
              </div>
              <select
                value={formCurrency}
                onChange={(e) => setFormCurrency(e.target.value as CurrencyCode)}
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
              >
                <option value="IRR">ریال</option>
                <option value="IRT">تومان</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text">حساب بانکی</label>
                <HelpTip fieldKey="rec.account" />
              </div>
              <select
                value={formAccountId}
                onChange={(e) => setFormAccountId(e.target.value)}
                required
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
              >
                {activeAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.title} ({bankNameById.get(acc.bankId) ?? 'بانک'})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="mb-1.5 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text">دسته‌بندی (اختیاری)</label>
                <HelpTip fieldKey="rec.category" />
              </div>
              <select
                value={formCategoryId}
                onChange={(e) => setFormCategoryId(e.target.value)}
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
              >
                <option value="">بدون دسته‌بندی</option>
                {matchingCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.nameFa}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text">تاریخ شروع</label>
                <HelpTip fieldKey="rec.startDate" />
              </div>
              <input
                type="date"
                required
                value={formStartDate}
                onChange={(e) => setFormStartDate(e.target.value)}
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <div className="mb-1.5 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text">تاریخ پایان (اختیاری)</label>
                <HelpTip fieldKey="rec.endDate" />
              </div>
              <input
                type="date"
                value={formEndDate}
                onChange={(e) => setFormEndDate(e.target.value)}
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          {editingRule !== null && (
            <div>
              <div className="mb-1.5 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text">تاریخ سررسید بعدی</label>
                <HelpTip fieldKey="rec.nextDueDate" />
              </div>
              <input
                type="date"
                required
                value={formNextDueDate}
                onChange={(e) => setFormNextDueDate(e.target.value)}
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm tabular-nums"
              />
            </div>
          )}

          <div>
            <div className="mb-1.5 flex items-center gap-1.5">
              <label className="text-xs font-medium bm-text">زمان یادآوری</label>
              <HelpTip fieldKey="rec.reminderDays" />
            </div>
            <select
              value={formReminderDays}
              onChange={(e) => setFormReminderDays(Number(e.target.value))}
              className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
            >
              {REMINDER_DAY_OPTIONS.map((days) => (
                <option key={days} value={days}>
                  {days === 0
                    ? 'همان‌روز سررسید'
                    : `${days.toLocaleString('fa-IR')} روز قبل از سررسید`}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-start gap-2 rounded-lg border bm-border p-3">
            <label className="flex flex-1 items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={formAutoRecord}
                onChange={(e) => setFormAutoRecord(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[var(--bm-primary)]"
              />
              <span className="text-xs leading-5 bm-text-muted">
                <strong className="block font-medium bm-text">ثبت خودکار در دفتر کل هنگام سررسید</strong>
                در صورت فعال بودن، هنگام باز کردن برنامه، نوبت‌های سررسیدشده بدون ایجاد تکراری به‌صورت خودکار ثبت می‌شوند.
              </span>
            </label>
            <HelpTip fieldKey="rec.autoRecord" className="mt-0.5" />
          </div>

          <div>
            <div className="mb-1.5 flex items-center gap-1.5">
              <label className="text-xs font-medium bm-text">توضیحات (اختیاری — رمزنگاری محلی)</label>
              <HelpTip fieldKey="rec.description" />
            </div>
            <input
              type="text"
              maxLength={500}
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder="یادداشت کوتاه یا شماره قبض"
              className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t bm-border pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border bm-btn-secondary px-4 py-2 text-xs font-medium"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bm-primary-btn px-4 py-2 text-xs font-medium disabled:opacity-50"
            >
              {isSubmitting
                ? 'در حال ذخیره...'
                : editingRule
                  ? 'ذخیره تغییرات'
                  : 'ثبت زمان‌بندی'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deletingRule !== null}
        title="حذف زمان‌بندی دوره‌ای"
        description={`آیا از حذف «${deletingRule?.title ?? ''}» اطمینان دارید؟ تراکنش‌هایی که قبلاً در دفتر کل ثبت شده‌اند حذف نخواهند شد.`}
        confirmLabel="حذف زمان‌بندی"
        tone="danger"
        onCancel={() => setDeletingRule(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
