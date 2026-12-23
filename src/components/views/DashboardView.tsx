import { useMemo } from 'react';
import { ArrowDownLeft, ArrowUpRight, CalendarClock, Plus } from 'lucide-react';
import {
  calculateCashFlowIrr,
  evaluateRecurringStatus,
  summarizeAccounts,
  summarizeByCategoryIrr,
  summarizeByMonthIrr,
} from '@bank-manager/core';
import { useBankManager } from '../../context/BankManagerContext';
import { HelpTip } from '../ui/HelpTip';
import {
  extractMonthKey,
  formatDateForSettings,
  formatDisplayMoneyFromIrr,
  formatRelativeDaysFa,
  TRANSACTION_SOURCE_LABEL_FA,
  TRANSACTION_TYPE_LABEL_FA,
} from '../../utils/format';

interface DashboardViewProps {
  readonly onOpenNewTransaction: () => void;
  readonly onNavigate: (tab: 'transactions' | 'banks' | 'categories' | 'recurring') => void;
}

export function DashboardView({ onOpenNewTransaction, onNavigate }: DashboardViewProps) {
  const { banks, accounts, categories, transactions, recurringRules, recurringSummary, settings } =
    useBankManager();

  const summary = useMemo(() => calculateCashFlowIrr(transactions), [transactions]);
  const monthlyRows = useMemo(
    () =>
      summarizeByMonthIrr(transactions, (iso) => extractMonthKey(iso, settings.calendarSystem)).slice(
        -6,
      ),
    [settings.calendarSystem, transactions],
  );
  const categoryRows = useMemo(
    () => summarizeByCategoryIrr(transactions).slice(0, 6),
    [transactions],
  );
  const accountRows = useMemo(
    () => summarizeAccounts(accounts, transactions),
    [accounts, transactions],
  );

  const bankNameById = useMemo(() => new Map(banks.map((b) => [b.id, b.nameFa])), [banks]);
  const accountTitleById = useMemo(() => new Map(accounts.map((a) => [a.id, a.title])), [accounts]);
  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.nameFa])),
    [categories],
  );

  const recentTransactions = transactions.slice(0, 6);
  const dueReminders = useMemo(() => {
    const nowIso = new Date().toISOString();
    return recurringRules
      .map((rule) => ({ rule, status: evaluateRecurringStatus(rule, nowIso) }))
      .filter((item) => item.status.needsReminder)
      .slice(0, 3);
  }, [recurringRules]);
  const maxMonthlyMagnitude = useMemo(() => {
    let max = 1;
    for (const row of monthlyRows) {
      const inflow = row.totalIncomeIrr + row.totalRefundIrr;
      const outflow = row.totalExpenseIrr + row.totalFeeIrr;
      if (inflow > max) max = inflow;
      if (outflow > max) max = outflow;
    }
    return max;
  }, [monthlyRows]);

  const money = (amountIrr: number) =>
    formatDisplayMoneyFromIrr(amountIrr, settings.displayCurrency, settings.locale);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight bm-text">داشبورد مالی</h1>
            <HelpTip sectionKey="dashboard" variant="section" />
          </div>
          <p className="mt-1 text-sm bm-text-muted">
            تمامی ارقام مستقیماً از دیتابیس محلی دستگاه محاسبه می‌شوند و انتقال‌های داخلی از درآمد و هزینه کسر شده‌اند.
          </p>
        </div>
        {accounts.length === 0 && (
          <button
            type="button"
            onClick={() => onNavigate('banks')}
            className="rounded-lg border bm-btn-secondary px-4 py-2 text-sm font-medium whitespace-nowrap shrink-0"
          >
            افزودن اولین بانک و حساب
          </button>
        )}
      </div>

      {/* Primary KPI Strip — Single-elevation clean border grid */}
      <section className="grid grid-cols-1 divide-y divide-[var(--bm-border)] overflow-hidden rounded-xl border bm-surface sm:grid-cols-3 sm:divide-x sm:divide-x-reverse sm:divide-y-0">
        <div className="p-6">
          <div className="flex items-center justify-between text-xs bm-text-muted">
            <span>مجموع درآمد</span>
            <ArrowDownLeft className="h-4 w-4 bm-positive-text" />
          </div>
          <p className="mt-3 text-2xl font-semibold tabular-nums bm-text">
            {money(summary.totalIncomeIrr)}
          </p>
          <p className="mt-1.5 text-xs bm-text-muted">
            بازگشت وجه (جداگانه): <span className="tabular-nums">{money(summary.totalRefundIrr)}</span>
          </p>
        </div>

        <div className="p-6">
          <div className="flex items-center justify-between text-xs bm-text-muted">
            <span>مجموع هزینه</span>
            <ArrowUpRight className="h-4 w-4 bm-negative-text" />
          </div>
          <p className="mt-3 text-2xl font-semibold tabular-nums bm-text">
            {money(summary.totalExpenseIrr)}
          </p>
          <p className="mt-1.5 text-xs bm-text-muted">
            کارمزد (جداگانه): <span className="tabular-nums">{money(summary.totalFeeIrr)}</span>
          </p>
        </div>

        <div className="p-6">
          <div className="flex items-center justify-between text-xs bm-text-muted">
            <span>خالص جریان نقدی</span>
          </div>
          <p
            className={`mt-3 text-2xl font-semibold tabular-nums ${
              summary.netCashFlowIrr > 0
                ? 'bm-positive-text'
                : summary.netCashFlowIrr < 0
                  ? 'bm-negative-text'
                  : 'bm-text'
            }`}
          >
            {money(summary.netCashFlowIrr)}
          </p>
          <p className="mt-1.5 text-xs bm-text-muted">
            انتقال‌های داخلی مستثنی‌شده: <span className="tabular-nums">{summary.excludedTransferLegCount}</span>
          </p>
        </div>
      </section>

      {/* Automated Recurring Transaction Reminders Banner */}
      {dueReminders.length > 0 && (
        <section className="flex flex-col gap-3 rounded-xl border bm-warning-banner px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <CalendarClock className="h-4 w-4 shrink-0" />
              <span>یادآور تراکنش‌های دوره‌ای ({recurringSummary.reminderCount.toLocaleString('fa-IR')} مورد پیش‌رو یا سررسیدشده)</span>
            </div>
            <p className="text-xs leading-5 opacity-90">
              {dueReminders
                .map(({ rule, status }) => `${rule.title} (${formatRelativeDaysFa(status.daysUntilDue)})`)
                .join(' · ')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('recurring')}
            className="rounded-lg border bm-btn-secondary px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0"
          >
            بررسی و ثبت
          </button>
        </section>
      )}

      {/* Empty onboarding banner when ledger is genuinely empty */}
      {transactions.length === 0 && (
        <section className="flex flex-col items-start justify-between gap-4 rounded-xl border bm-surface px-6 py-8 sm:flex-row sm:items-center">
          <div className="max-w-xl">
            <h2 className="text-base font-semibold bm-text">هنوز تراکنشی ثبت نشده است</h2>
            <p className="mt-1 text-sm leading-6 bm-text-muted">
              این برنامه از داده نمایشی جعلی استفاده نمی‌کند. برای شروع، یک بانک و حساب بسازید و اولین تراکنش خود را ثبت کنید یا فایل پشتیبان <span className="font-mono">.bmbackup</span> را بازیابی نمایید.
            </p>
          </div>
          <button
            type="button"
            onClick={accounts.length === 0 ? () => onNavigate('banks') : onOpenNewTransaction}
            className="inline-flex items-center gap-2 rounded-lg bm-primary-btn px-4 py-2.5 text-sm font-medium whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>{accounts.length === 0 ? 'ایجاد بانک و حساب' : 'ثبت اولین تراکنش'}</span>
          </button>
        </section>
      )}

      {/* Monthly Summary & Category Breakdown */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-xl border bm-surface p-6 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold bm-text">خلاصه مالی ماهانه</h2>
              <p className="mt-0.5 text-xs bm-text-muted">مقایسه ورودی (درآمد + بازگشت وجه) و خروجی (هزینه + کارمزد)</p>
            </div>
            <div className="flex items-center gap-4 text-xs bm-text-muted">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bm-positive-bg" />
                ورودی
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bm-outflow-bar" />
                خروجی
              </span>
            </div>
          </div>

          {monthlyRows.length === 0 ? (
            <div className="flex h-44 items-center justify-center text-sm bm-text-subtle">
              پس از ثبت تراکنش، نمودار ماهانه نمایش داده می‌شود.
            </div>
          ) : (
            <div className="mt-6 space-y-4">
              {monthlyRows.map((row) => {
                const inflow = row.totalIncomeIrr + row.totalRefundIrr;
                const outflow = row.totalExpenseIrr + row.totalFeeIrr;
                const inflowPct = Math.round((inflow / maxMonthlyMagnitude) * 100);
                const outflowPct = Math.round((outflow / maxMonthlyMagnitude) * 100);
                return (
                  <div key={row.monthKey} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs bm-text-muted">
                      <span className="font-medium bm-text">{row.monthKey}</span>
                      <span className="tabular-nums">
                        خالص: {money(row.netCashFlowIrr)}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-2.5 w-full overflow-hidden rounded-xs bm-surface-muted">
                        <div
                          className="h-full bm-positive-bg transition-all duration-300"
                          style={{ width: `${String(inflowPct)}%` }}
                        />
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-xs bm-surface-muted">
                        <div
                          className="h-full bm-outflow-bar transition-all duration-300"
                          style={{ width: `${String(outflowPct)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-xl border bm-surface p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold bm-text">مرور دسته‌بندی‌ها</h2>
            <button
              type="button"
              onClick={() => onNavigate('categories')}
              className="text-xs font-medium bm-accent-text hover:underline"
            >
              مدیریت
            </button>
          </div>
          {categoryRows.length === 0 ? (
            <div className="flex h-44 flex-col items-center justify-center gap-2 text-center">
              <p className="text-sm bm-text-subtle">داده‌ای برای دسته‌بندی وجود ندارد.</p>
              <button
                type="button"
                onClick={() => onNavigate('categories')}
                className="text-xs font-medium bm-accent-text hover:underline"
              >
                تنظیم دسته‌بندی‌ها
              </button>
            </div>
          ) : (
            <div className="mt-5 space-y-3.5">
              {(() => {
                const maxCatAmount = Math.max(1, ...categoryRows.map((r) => r.totalAmountIrr));
                return categoryRows.map((row) => {
                  const pct = Math.round((row.totalAmountIrr / maxCatAmount) * 100);
                  const isInflow = row.type === 'INCOME' || row.type === 'REFUND';
                  const isOutflow = row.type === 'EXPENSE' || row.type === 'FEE';
                  return (
                    <div key={`${row.categoryId}-${row.type}`} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <div className="min-w-0 truncate">
                          <span className="font-medium bm-text">
                            {row.categoryId === 'UNCATEGORIZED'
                              ? 'دسته‌بندی‌نشده'
                              : (categoryNameById.get(row.categoryId) ?? 'حذف‌شده')}
                          </span>
                          <span className="mr-1.5 text-xs bm-text-subtle">
                            · {TRANSACTION_TYPE_LABEL_FA[row.type]}
                          </span>
                        </div>
                        <span
                          className={`tabular-nums text-xs font-semibold shrink-0 ${
                            isInflow ? 'bm-positive-text' : isOutflow ? 'bm-negative-text' : 'bm-text-muted'
                          }`}
                        >
                          {money(row.totalAmountIrr)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-xs bm-surface-muted">
                          <div
                            className={`h-full transition-all duration-300 ${
                              isInflow
                                ? 'bm-positive-bg'
                                : isOutflow
                                  ? 'bm-outflow-bar'
                                  : 'bg-[var(--bm-text-subtle)]'
                            }`}
                            style={{ width: `${String(Math.max(pct, 3))}%` }}
                          />
                        </div>
                        <span className="text-[11px] tabular-nums bm-text-subtle shrink-0">
                          {row.transactionCount.toLocaleString('fa-IR')} مورد
                        </span>
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          )}
        </section>
      </div>

      {/* Account Overview & Recent Transactions */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-xl border bm-surface p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold bm-text">نمای کلی حساب‌ها</h2>
            <button
              type="button"
              onClick={() => onNavigate('banks')}
              className="text-xs font-medium bm-accent-text hover:underline"
            >
              مشاهده همه
            </button>
          </div>
          {accountRows.length === 0 ? (
            <p className="mt-8 text-center text-sm bm-text-subtle">هنوز حسابی اضافه نشده است.</p>
          ) : (
            <div className="mt-4 divide-y bm-divider">
              {accountRows.map((row) => (
                <div key={row.accountId} className="py-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium bm-text">{row.title}</span>
                    <span className="tabular-nums font-medium bm-text">
                      {money(row.cashFlowSummary.netCashFlowIrr)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs bm-text-muted">
                    {bankNameById.get(row.bankId) ?? 'بانک'} · {row.activeTransactionCount} تراکنش
                    {row.isDisabled ? ' · غیرفعال' : ''}
                  </p>
                  {row.smsObservedBalanceIrr !== undefined && (
                    <p className="mt-1 text-xs bm-warning-text">
                      مانده مشاهده‌شده در پیامک (تأییدنشده):{' '}
                      <span className="tabular-nums">{money(row.smsObservedBalanceIrr)}</span>
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border bm-surface lg:col-span-2">
          <div className="flex items-center justify-between border-b bm-border px-6 py-4">
            <h2 className="text-sm font-semibold bm-text">تراکنش‌های اخیر</h2>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="text-xs font-medium bm-accent-text hover:underline"
            >
              مشاهده دفتر کل
            </button>
          </div>
          {recentTransactions.length === 0 ? (
            <p className="px-6 py-10 text-center text-sm bm-text-subtle">
              تراکنشی در دفتر کل موجود نیست.
            </p>
          ) : (
            <div className="divide-y bm-divider">
              {recentTransactions.map((tx) => {
                const amtIrr = tx.normalizedAmountIrr ?? (tx.currency === 'IRT' ? tx.amount * 10 : tx.amount);
                const isPositive = tx.type === 'INCOME' || tx.type === 'REFUND';
                const isNegative = tx.type === 'EXPENSE' || tx.type === 'FEE';
                return (
                  <div
                    key={tx.id}
                    className="bm-hover-row flex items-center justify-between gap-4 px-6 py-3 text-sm transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium bm-text">
                        {tx.description ?? TRANSACTION_TYPE_LABEL_FA[tx.type]}
                      </p>
                      <p className="mt-0.5 text-xs bm-text-muted">
                        {accountTitleById.get(tx.accountId) ?? 'حساب'}
                        {' · '}
                        {TRANSACTION_SOURCE_LABEL_FA[tx.source]}
                        {' · '}
                        <span className="tabular-nums">
                          {formatDateForSettings(tx.transactionAt, settings.calendarSystem)}
                        </span>
                      </p>
                    </div>
                    <div className="text-left shrink-0">
                      <p
                        className={`tabular-nums font-medium ${
                          isPositive
                            ? 'bm-positive-text'
                            : isNegative
                              ? 'bm-negative-text'
                              : 'bm-text-muted'
                        }`}
                      >
                        {isPositive ? '+ ' : isNegative ? '− ' : ''}
                        {money(amtIrr)}
                      </p>
                      <p className="text-xs bm-text-subtle">{TRANSACTION_TYPE_LABEL_FA[tx.type]}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
