import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  FolderPlus,
  Lock,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import type { Category, CategoryKind, EntityId } from '@bank-manager/types';
import { DEFAULT_SYSTEM_CATEGORY_TEMPLATES } from '@bank-manager/core';
import { useBankManager } from '../../context/BankManagerContext';
import { formatDisplayMoneyFromIrr, TRANSACTION_TYPE_LABEL_FA } from '../../utils/format';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { HelpTip } from '../ui/HelpTip';
import { Modal } from '../ui/Modal';

type KindFilter = 'ALL' | CategoryKind;

const KIND_ORDER: readonly CategoryKind[] = ['EXPENSE', 'INCOME', 'REFUND', 'FEE', 'TRANSFER'];

const KIND_META: Record<
  CategoryKind,
  {
    readonly shortLabel: string;
    readonly subtitle: string;
    readonly icon: typeof ArrowUpRight;
    readonly barClass: string;
    readonly amountClass: string;
    readonly signPrefix: string;
  }
> = {
  EXPENSE: {
    shortLabel: 'هزینه',
    subtitle: 'مخارج روزمره، خریدها، قبوض و پرداخت‌های خروجی',
    icon: ArrowUpRight,
    barClass: 'bm-outflow-bar',
    amountClass: 'bm-negative-text',
    signPrefix: '− ',
  },
  INCOME: {
    shortLabel: 'درآمد',
    subtitle: 'حقوق، واریزی‌ها، فروش و سایر منابع ورودی',
    icon: ArrowDownLeft,
    barClass: 'bm-positive-bg',
    amountClass: 'bm-positive-text',
    signPrefix: '+ ',
  },
  REFUND: {
    shortLabel: 'بازگشت وجه',
    subtitle: 'استرداد خریدها و اصلاحیه‌های برگشتی (مجزا از درآمد)',
    icon: RotateCcw,
    barClass: 'bm-positive-bg',
    amountClass: 'bm-positive-text',
    signPrefix: '+ ',
  },
  FEE: {
    shortLabel: 'کارمزد',
    subtitle: 'کارمزد انتقال، خدمات بانکی و هزینه‌های نگهداری حساب',
    icon: Receipt,
    barClass: 'bm-outflow-bar',
    amountClass: 'bm-negative-text',
    signPrefix: '− ',
  },
  TRANSFER: {
    shortLabel: 'انتقال داخلی',
    subtitle: 'جابه‌جایی بین حساب‌های خودتان (مستثنی از سود و زیان)',
    icon: ArrowLeftRight,
    barClass: 'bg-[var(--bm-text-subtle)]',
    amountClass: 'bm-text-muted',
    signPrefix: '',
  },
};

interface CategoryStats {
  readonly txCount: number;
  readonly totalIrr: number;
  readonly recurringCount: number;
}

function collectDescendantIds(rootId: EntityId, categories: readonly Category[]): Set<EntityId> {
  const result = new Set<EntityId>([rootId]);
  const childrenByParent = new Map<EntityId, EntityId[]>();
  for (const cat of categories) {
    if (cat.parentId !== undefined) {
      const list = childrenByParent.get(cat.parentId) ?? [];
      list.push(cat.id);
      childrenByParent.set(cat.parentId, list);
    }
  }
  const stack: EntityId[] = [rootId];
  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined) break;
    const kids = childrenByParent.get(current) ?? [];
    for (const kid of kids) {
      if (!result.has(kid)) {
        result.add(kid);
        stack.push(kid);
      }
    }
  }
  return result;
}

export function CategoriesView() {
  const {
    adapter,
    categories,
    transactions,
    recurringRules,
    settings,
    categoryService,
    refreshAll,
    notify,
  } = useBankManager();

  const [kindFilter, setKindFilter] = useState<KindFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal state (shared cleanly for Create, Create Subcategory, and Edit)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [formNameFa, setFormNameFa] = useState('');
  const [formNameEn, setFormNameEn] = useState('');
  const [formKind, setFormKind] = useState<CategoryKind>('EXPENSE');
  const [formParentId, setFormParentId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [deletingCategory, setDeletingCategory] = useState<Category | null>(null);

  const money = (amountIrr: number) =>
    formatDisplayMoneyFromIrr(amountIrr, settings.displayCurrency, settings.locale);

  // Per-category real usage stats aggregated strictly from local IndexedDB records
  const stats = useMemo(() => {
    const byCategory = new Map<EntityId, CategoryStats>();
    const uncategorizedByKind = new Map<CategoryKind, { count: number; totalIrr: number }>();
    const kindTotals = new Map<CategoryKind, { count: number; totalIrr: number }>();

    for (const k of KIND_ORDER) {
      uncategorizedByKind.set(k, { count: 0, totalIrr: 0 });
      kindTotals.set(k, { count: 0, totalIrr: 0 });
    }

    for (const tx of transactions) {
      const amtIrr = tx.normalizedAmountIrr ?? (tx.currency === 'IRT' ? tx.amount * 10 : tx.amount);
      const kt = kindTotals.get(tx.type) ?? { count: 0, totalIrr: 0 };
      kindTotals.set(tx.type, { count: kt.count + 1, totalIrr: kt.totalIrr + amtIrr });

      if (tx.categoryId === undefined) {
        const u = uncategorizedByKind.get(tx.type) ?? { count: 0, totalIrr: 0 };
        uncategorizedByKind.set(tx.type, { count: u.count + 1, totalIrr: u.totalIrr + amtIrr });
        continue;
      }

      const prev = byCategory.get(tx.categoryId) ?? { txCount: 0, totalIrr: 0, recurringCount: 0 };
      byCategory.set(tx.categoryId, {
        ...prev,
        txCount: prev.txCount + 1,
        totalIrr: prev.totalIrr + amtIrr,
      });
    }

    for (const rule of recurringRules) {
      if (rule.categoryId === undefined) continue;
      const prev = byCategory.get(rule.categoryId) ?? { txCount: 0, totalIrr: 0, recurringCount: 0 };
      byCategory.set(rule.categoryId, { ...prev, recurringCount: prev.recurringCount + 1 });
    }

    let totalUncategorized = 0;
    for (const v of uncategorizedByKind.values()) totalUncategorized += v.count;

    let topCategory: { readonly category: Category; readonly totalIrr: number; readonly txCount: number } | null = null;
    for (const cat of categories) {
      const s = byCategory.get(cat.id);
      if (s === undefined || s.totalIrr === 0) continue;
      if (topCategory === null || s.totalIrr > topCategory.totalIrr) {
        topCategory = { category: cat, totalIrr: s.totalIrr, txCount: s.txCount };
      }
    }

    const usedCategoryCount = categories.filter((c) => (byCategory.get(c.id)?.txCount ?? 0) > 0).length;
    const systemCount = categories.filter((c) => c.isSystem).length;
    const customCount = categories.length - systemCount;

    return {
      byCategory,
      uncategorizedByKind,
      kindTotals,
      totalUncategorized,
      topCategory,
      usedCategoryCount,
      systemCount,
      customCount,
    };
  }, [categories, recurringRules, transactions]);

  const missingTemplatesCount = useMemo(() => {
    return DEFAULT_SYSTEM_CATEGORY_TEMPLATES.filter(
      (tpl) => !categories.some((c) => c.nameFa === tpl.nameFa && c.kind === tpl.kind),
    ).length;
  }, [categories]);

  const childrenByParentId = useMemo(() => {
    const map = new Map<EntityId, Category[]>();
    for (const cat of categories) {
      if (cat.parentId === undefined) continue;
      const list = map.get(cat.parentId) ?? [];
      list.push(cat);
      map.set(cat.parentId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.sortOrder - b.sortOrder || a.nameFa.localeCompare(b.nameFa, 'fa'));
    }
    return map;
  }, [categories]);

  const queryNormalized = searchQuery.trim().toLowerCase();

  const matchesSearch = (cat: Category): boolean => {
    if (queryNormalized.length === 0) return true;
    const faMatch = cat.nameFa.toLowerCase().includes(queryNormalized);
    const enMatch = (cat.nameEn ?? '').toLowerCase().includes(queryNormalized);
    return faMatch || enMatch;
  };

  const visibleKinds = useMemo(
    () => (kindFilter === 'ALL' ? KIND_ORDER : [kindFilter]),
    [kindFilter],
  );

  // Eligible parents for the modal dropdown (same kind, excludes self & descendants)
  const parentOptions = useMemo(() => {
    const blocked =
      editingCategory !== null ? collectDescendantIds(editingCategory.id, categories) : new Set<EntityId>();
    return categories.filter((c) => c.kind === formKind && !blocked.has(c.id));
  }, [categories, editingCategory, formKind]);

  const openCreateModal = (presetKind: CategoryKind = 'EXPENSE', presetParentId = '') => {
    setEditingCategory(null);
    setFormNameFa('');
    setFormNameEn('');
    setFormKind(presetKind);
    setFormParentId(presetParentId);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (cat: Category) => {
    setEditingCategory(cat);
    setFormNameFa(cat.nameFa);
    setFormNameEn(cat.nameEn ?? '');
    setFormKind(cat.kind);
    setFormParentId(cat.parentId ?? '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedFa = formNameFa.trim();
    if (trimmedFa.length === 0) {
      setFormError('نام فارسی دسته‌بندی الزامی است.');
      return;
    }

    setBusy(true);
    try {
      const trimmedEn = formNameEn.trim();
      if (editingCategory === null) {
        await categoryService.createCategory({
          nameFa: trimmedFa,
          kind: formKind,
          ...(trimmedEn.length > 0 ? { nameEn: trimmedEn } : {}),
          ...(formParentId.length > 0 ? { parentId: formParentId } : {}),
        });
        notify(formParentId.length > 0 ? 'زیرشاخه جدید اضافه شد.' : 'دسته‌بندی جدید ذخیره شد.');
      } else {
        await categoryService.updateCategory(editingCategory.id, {
          nameFa: trimmedFa,
          nameEn: trimmedEn.length > 0 ? trimmedEn : null,
          parentId: formParentId.length > 0 ? formParentId : null,
        });
        notify(`دسته‌بندی «${trimmedFa}» به‌روزرسانی شد.`);
      }
      await refreshAll();
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'ذخیره دسته‌بندی ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  const handleInitDefaults = async () => {
    setBusy(true);
    try {
      const now = new Date().toISOString();
      let addedCount = 0;
      for (const tpl of DEFAULT_SYSTEM_CATEGORY_TEMPLATES) {
        const exists = categories.some((c) => c.nameFa === tpl.nameFa && c.kind === tpl.kind);
        if (exists) continue;
        await adapter.repositories.categories.upsert({
          id: crypto.randomUUID(),
          nameFa: tpl.nameFa,
          nameEn: tpl.nameEn,
          kind: tpl.kind,
          isSystem: true,
          sortOrder: tpl.sortOrder,
          createdAt: now,
          updatedAt: now,
        });
        addedCount += 1;
      }
      await refreshAll();
      notify(
        addedCount > 0
          ? `${addedCount.toLocaleString('fa-IR')} دسته پایه اضافه شد.`
          : 'همه دسته‌های پایه از قبل موجود هستند.',
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در افزودن دسته‌های پایه.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (deletingCategory === null) return;
    setBusy(true);
    try {
      // Detach any direct children cleanly before deleting parent so they stay visible at root.
      const kids = childrenByParentId.get(deletingCategory.id) ?? [];
      for (const kid of kids) {
        await categoryService.reparentCategory(kid.id, null);
      }
      await categoryService.softDeleteCategory(deletingCategory.id);
      await refreshAll();
      setDeletingCategory(null);
      notify('دسته‌بندی حذف شد.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'حذف دسته‌بندی مجاز نیست.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const deleteImpactSummary = useMemo(() => {
    if (deletingCategory === null) return '';
    const txCount = stats.byCategory.get(deletingCategory.id)?.txCount ?? 0;
    const childCount = childrenByParentId.get(deletingCategory.id)?.length ?? 0;
    const parts: string[] = [];
    if (txCount > 0) {
      parts.push(`${txCount.toLocaleString('fa-IR')} تراکنش متصل بدون دسته خواهند ماند`);
    }
    if (childCount > 0) {
      parts.push(`${childCount.toLocaleString('fa-IR')} زیرشاخه به سطح اصلی منتقل می‌شوند`);
    }
    return parts.length > 0 ? ` (${parts.join(' و ')}).` : ' تراکنش‌های مالی شما دست‌نخورده باقی می‌مانند.';
  }, [childrenByParentId, deletingCategory, stats.byCategory]);

  const anySectionHasMatches = useMemo(() => {
    if (queryNormalized.length === 0) return true;
    return visibleKinds.some((k) => categories.some((c) => c.kind === k && matchesSearch(c)));
  }, [categories, queryNormalized, visibleKinds]);

  const renderCategoryRow = (
    cat: Category,
    kindTotalIrr: number,
    isChild: boolean,
  ) => {
    const meta = KIND_META[cat.kind];
    const rowStats = stats.byCategory.get(cat.id) ?? { txCount: 0, totalIrr: 0, recurringCount: 0 };
    const childCount = childrenByParentId.get(cat.id)?.length ?? 0;
    const sharePct = kindTotalIrr > 0 ? Math.round((rowStats.totalIrr / kindTotalIrr) * 100) : 0;

    return (
      <div
        key={cat.id}
        className={`bm-hover-row flex flex-col gap-3 px-5 py-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between ${
          isChild ? 'pr-9 sm:pr-11' : ''
        }`}
      >
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-sm font-medium bm-text">{cat.nameFa}</span>
            {cat.nameEn && (
              <span className="text-xs bm-text-subtle font-normal" dir="ltr">
                {cat.nameEn}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs bm-text-muted">
            <span>{cat.isSystem ? 'سیستمی' : 'سفارشی'}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {rowStats.txCount === 0
                ? 'بدون تراکنش'
                : `${rowStats.txCount.toLocaleString('fa-IR')} تراکنش`}
            </span>
            {childCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {childCount.toLocaleString('fa-IR')} زیرشاخه
                </span>
              </>
            )}
            {rowStats.recurringCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {rowStats.recurringCount.toLocaleString('fa-IR')} دوره‌ای
                </span>
              </>
            )}
          </div>

          {rowStats.totalIrr > 0 && kindTotalIrr > 0 && (
            <div className="flex items-center gap-2.5 pt-0.5 max-w-sm">
              <div className="h-1.5 flex-1 overflow-hidden rounded-xs bm-surface-muted">
                <div
                  className={`h-full transition-all duration-300 ${meta.barClass}`}
                  style={{ width: `${String(Math.max(sharePct, 2))}%` }}
                />
              </div>
              <span className="w-10 text-left text-[11px] tabular-nums bm-text-subtle">
                {sharePct.toLocaleString('fa-IR')}٪
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-4 sm:justify-end shrink-0">
          <div className="text-left min-w-[7rem]">
            {rowStats.totalIrr > 0 ? (
              <p className={`text-sm font-semibold tabular-nums ${meta.amountClass}`}>
                {meta.signPrefix}
                {money(rowStats.totalIrr)}
              </p>
            ) : (
              <p className="text-xs bm-text-subtle tabular-nums">—</p>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => openCreateModal(cat.kind, cat.id)}
              title={`افزودن زیرشاخه برای ${cat.nameFa}`}
              aria-label={`افزودن زیرشاخه برای ${cat.nameFa}`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md bm-text-subtle transition-colors hover:bg-[var(--bm-surface-muted)] hover:text-[var(--bm-text)]"
            >
              <FolderPlus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => openEditModal(cat)}
              title={`ویرایش ${cat.nameFa}`}
              aria-label={`ویرایش ${cat.nameFa}`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md bm-text-subtle transition-colors hover:bg-[var(--bm-surface-muted)] hover:text-[var(--bm-text)]"
            >
              <Pencil className="h-4 w-4" />
            </button>
            {cat.isSystem ? (
              <span
                title="دسته سیستمی محافظت‌شده (قابل ویرایش، غیرقابل حذف)"
                aria-label="دسته سیستمی محافظت‌شده"
                className="inline-flex h-8 w-8 items-center justify-center bm-text-subtle opacity-55"
              >
                <Lock className="h-3.5 w-3.5" />
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setDeletingCategory(cat)}
                title={`حذف ${cat.nameFa}`}
                aria-label={`حذف ${cat.nameFa}`}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md bm-text-subtle transition-colors hover:bg-[var(--bm-negative-soft)] hover:text-[var(--bm-negative)]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight bm-text">دسته‌بندی‌ها</h1>
            <HelpTip sectionKey="categories" variant="section" />
          </div>
          <p className="mt-1 text-sm bm-text-muted">
            ساختار گروه‌بندی تراکنش‌ها، زیرشاخه‌ها و سهم هر دسته از گردش مالی شما. دسته‌های سیستمی قابل ویرایش و محافظت‌شده در برابر حذف هستند.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {missingTemplatesCount > 0 && categories.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleInitDefaults()}
              className="rounded-lg border bm-btn-secondary px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              تکمیل دسته‌های پایه ({missingTemplatesCount.toLocaleString('fa-IR')})
            </button>
          )}
          <button
            type="button"
            onClick={() => openCreateModal(kindFilter === 'ALL' ? 'EXPENSE' : kindFilter)}
            className="inline-flex items-center gap-1.5 rounded-lg bm-primary-btn px-4 py-2 text-sm font-medium whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>دسته جدید</span>
          </button>
        </div>
      </div>

      {/* Single-elevation Summary Strip */}
      {categories.length > 0 && (
        <section className="grid grid-cols-1 divide-y divide-[var(--bm-border)] overflow-hidden rounded-xl border bm-surface sm:grid-cols-3 sm:divide-x sm:divide-x-reverse sm:divide-y-0">
          <div className="p-5">
            <p className="text-xs bm-text-muted">مجموع دسته‌ها</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums bm-text">
              {categories.length.toLocaleString('fa-IR')}
            </p>
            <p className="mt-1 text-xs bm-text-subtle">
              {stats.systemCount.toLocaleString('fa-IR')} سیستمی ·{' '}
              {stats.customCount.toLocaleString('fa-IR')} سفارشی
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs bm-text-muted">دسته‌های دارای تراکنش</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums bm-text">
              {stats.usedCategoryCount.toLocaleString('fa-IR')}
            </p>
            <p
              className={`mt-1 text-xs ${
                stats.totalUncategorized > 0 ? 'bm-warning-text' : 'bm-text-subtle'
              }`}
            >
              {stats.totalUncategorized > 0
                ? `${stats.totalUncategorized.toLocaleString('fa-IR')} تراکنش بدون دسته`
                : 'همه تراکنش‌ها دسته‌بندی شده‌اند'}
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs bm-text-muted">بیشترین گردش مالی</p>
            {stats.topCategory !== null ? (
              <>
                <p className="mt-2 truncate text-lg font-semibold bm-text">
                  {stats.topCategory.category.nameFa}
                </p>
                <p className="mt-1 text-xs tabular-nums bm-text-subtle">
                  {money(stats.topCategory.totalIrr)} ·{' '}
                  {stats.topCategory.txCount.toLocaleString('fa-IR')} تراکنش
                </p>
              </>
            ) : (
              <>
                <p className="mt-2 text-2xl font-semibold bm-text-subtle">—</p>
                <p className="mt-1 text-xs bm-text-subtle">پس از ثبت تراکنش محاسبه می‌شود</p>
              </>
            )}
          </div>
        </section>
      )}

      {/* Clean Empty Onboarding State when Zero Categories Exist */}
      {categories.length === 0 ? (
        <section className="rounded-xl border bm-surface p-6 sm:p-8">
          <div className="max-w-2xl">
            <h2 className="text-base font-semibold bm-text">
              ساختار دسته‌بندی خود را راه‌اندازی کنید
            </h2>
            <p className="mt-1.5 text-sm leading-6 bm-text-muted">
              دسته‌بندی‌ها مشخص می‌کنند هر تراکنش به کدام بخش از زندگی مالی شما تعلق دارد و بدون اضافه کردن هیچ تراکنش جعلی، گزارش‌های داشبورد را دقیق می‌کنند. می‌توانید ۹ دسته استاندارد را با یک کلیک بسازید یا از صفر شروع کنید.
            </p>
          </div>

          <div className="mt-6 grid gap-x-8 gap-y-4 border-t bm-border pt-6 sm:grid-cols-2 lg:grid-cols-3">
            {KIND_ORDER.map((k) => {
              const meta = KIND_META[k];
              const Icon = meta.icon;
              const examples = DEFAULT_SYSTEM_CATEGORY_TEMPLATES.filter((t) => t.kind === k)
                .map((t) => t.nameFa)
                .join('، ');
              return (
                <div key={k} className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-semibold bm-text">
                    <Icon className={`h-4 w-4 shrink-0 ${meta.amountClass}`} />
                    <span>{TRANSACTION_TYPE_LABEL_FA[k]}</span>
                  </div>
                  <p className="text-xs leading-5 bm-text-muted">{meta.subtitle}</p>
                  <p className="text-xs leading-5 bm-text-subtle">نمونه: {examples}</p>
                </div>
              );
            })}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3 border-t bm-border pt-6">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleInitDefaults()}
              className="rounded-lg bm-primary-btn px-4 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              ایجاد دسته‌های پایه ({DEFAULT_SYSTEM_CATEGORY_TEMPLATES.length.toLocaleString('fa-IR')} دسته)
            </button>
            <button
              type="button"
              onClick={() => openCreateModal('EXPENSE')}
              className="rounded-lg border bm-btn-secondary px-4 py-2.5 text-sm font-medium whitespace-nowrap shrink-0"
            >
              ساخت دسته سفارشی
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Filter Toolbar */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-1 overflow-x-auto rounded-lg border bm-seg-track p-1">
              <button
                type="button"
                onClick={() => setKindFilter('ALL')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  kindFilter === 'ALL' ? 'bm-seg-active' : 'bm-seg-idle'
                }`}
              >
                همه ({categories.length.toLocaleString('fa-IR')})
              </button>
              {KIND_ORDER.map((k) => {
                const count = categories.filter((c) => c.kind === k).length;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setKindFilter(k)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      kindFilter === k ? 'bm-seg-active' : 'bm-seg-idle'
                    }`}
                  >
                    {KIND_META[k].shortLabel} ({count.toLocaleString('fa-IR')})
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-64 shrink-0">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 bm-text-subtle" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجو در نام دسته..."
                aria-label="جستجو در دسته‌بندی‌ها"
                className="w-full rounded-lg border bm-input py-2 pr-9 pl-3 text-sm"
              />
            </div>
          </div>

          {/* Hierarchical Category Sections */}
          {!anySectionHasMatches ? (
            <section className="rounded-xl border bm-surface px-6 py-12 text-center">
              <p className="text-sm font-medium bm-text">
                دسته‌بندی با عبارت «{searchQuery.trim()}» پیدا نشد.
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="mt-3 rounded-lg border bm-btn-secondary px-4 py-2 text-xs font-medium"
              >
                پاک کردن جستجو
              </button>
            </section>
          ) : (
            <div className="space-y-5">
              {visibleKinds.map((k) => {
                const meta = KIND_META[k];
                const Icon = meta.icon;
                const kindCats = categories.filter((c) => c.kind === k);
                const kindIdSet = new Set(kindCats.map((c) => c.id));
                const rootCats = kindCats.filter(
                  (c) => c.parentId === undefined || !kindIdSet.has(c.parentId),
                );
                const kindTotal = stats.kindTotals.get(k) ?? { count: 0, totalIrr: 0 };
                const uncategorized = stats.uncategorizedByKind.get(k) ?? { count: 0, totalIrr: 0 };

                // When searching, hide sections with zero matches in multi-section mode
                const hasMatchInSection = kindCats.some(matchesSearch);
                if (queryNormalized.length > 0 && !hasMatchInSection && kindFilter === 'ALL') {
                  return null;
                }

                return (
                  <section key={k} className="overflow-hidden rounded-xl border bm-surface">
                    {/* Section Header */}
                    <div className="flex flex-col gap-3 border-b bm-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Icon className={`h-4 w-4 shrink-0 ${meta.amountClass}`} />
                          <h2 className="text-sm font-semibold bm-text">
                            {TRANSACTION_TYPE_LABEL_FA[k]}
                          </h2>
                          <span className="text-xs bm-text-subtle tabular-nums">
                            · {kindCats.length.toLocaleString('fa-IR')} دسته
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs bm-text-muted">{meta.subtitle}</p>
                      </div>

                      <div className="flex items-center justify-between gap-4 sm:justify-end shrink-0">
                        {kindTotal.totalIrr > 0 && (
                          <div className="text-left">
                            <p className={`text-sm font-semibold tabular-nums ${meta.amountClass}`}>
                              {meta.signPrefix}
                              {money(kindTotal.totalIrr)}
                            </p>
                            <p className="text-[11px] bm-text-subtle tabular-nums">
                              {kindTotal.count.toLocaleString('fa-IR')} تراکنش
                            </p>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => openCreateModal(k)}
                          className="inline-flex items-center gap-1 rounded-lg border bm-btn-secondary px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>افزودن</span>
                        </button>
                      </div>
                    </div>

                    {/* Section Body */}
                    {kindCats.length === 0 ? (
                      <div className="flex flex-col items-start justify-between gap-3 px-5 py-6 sm:flex-row sm:items-center">
                        <p className="text-xs bm-text-subtle">
                          هنوز دسته‌ای برای {TRANSACTION_TYPE_LABEL_FA[k]} تعریف نشده است.
                        </p>
                        <button
                          type="button"
                          onClick={() => openCreateModal(k)}
                          className="text-xs font-medium bm-accent-text hover:underline whitespace-nowrap"
                        >
                          ساخت اولین دسته {meta.shortLabel}
                        </button>
                      </div>
                    ) : !hasMatchInSection ? (
                      <p className="px-5 py-6 text-xs bm-text-subtle">
                        موردی در {TRANSACTION_TYPE_LABEL_FA[k]} با این جستجو مطابقت ندارد.
                      </p>
                    ) : (
                      <div className="divide-y bm-divider">
                        {rootCats.map((root) => {
                          const kids = childrenByParentId.get(root.id) ?? [];
                          const rootMatches = matchesSearch(root);
                          const matchingKids = kids.filter(matchesSearch);
                          if (!rootMatches && matchingKids.length === 0) return null;

                          return (
                            <div key={root.id}>
                              {renderCategoryRow(root, kindTotal.totalIrr, false)}
                              {(queryNormalized.length > 0 ? matchingKids : kids).length > 0 && (
                                <div className="divide-y bm-divider border-t bm-border mr-5 border-r">
                                  {(queryNormalized.length > 0 ? matchingKids : kids).map((child) =>
                                    renderCategoryRow(child, kindTotal.totalIrr, true),
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}

                        {/* Uncategorized Transactions Row when present */}
                        {queryNormalized.length === 0 && uncategorized.count > 0 && (
                          <div className="flex flex-col gap-1 px-5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
                            <span className="bm-warning-text">
                              تراکنش‌های بدون دسته‌بندی در این بخش ·{' '}
                              <span className="tabular-nums">
                                {uncategorized.count.toLocaleString('fa-IR')} تراکنش
                              </span>
                            </span>
                            <span className="tabular-nums font-medium bm-text-muted">
                              {money(uncategorized.totalIrr)}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Create / Edit / Subcategory Modal */}
      <Modal
        open={modalOpen}
        title={
          editingCategory !== null
            ? `ویرایش «${editingCategory.nameFa}»`
            : formParentId.length > 0
              ? 'ایجاد زیرشاخه جدید'
              : 'ایجاد دسته‌بندی جدید'
        }
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {formError !== null && (
            <p className="rounded-lg border bm-negative-soft px-3.5 py-2.5 text-xs">{formError}</p>
          )}

          <div>
            <div className="mb-1.5 flex items-center gap-1.5">
              <label className="text-xs font-medium bm-text">نام فارسی دسته‌بندی</label>
              <HelpTip fieldKey="cat.nameFa" />
            </div>
            <input
              type="text"
              required
              maxLength={80}
              value={formNameFa}
              onChange={(e) => setFormNameFa(e.target.value)}
              placeholder="مثال: اشتراک نرم‌افزار، کافه، اجاره"
              className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center gap-1.5">
              <label className="text-xs font-medium bm-text">
                نام انگلیسی <span className="font-normal bm-text-subtle">(اختیاری)</span>
              </label>
              <HelpTip fieldKey="cat.nameEn" />
            </div>
            <input
              type="text"
              maxLength={80}
              dir="ltr"
              value={formNameEn}
              onChange={(e) => setFormNameEn(e.target.value)}
              placeholder="e.g. Subscriptions"
              className="w-full rounded-lg border bm-input px-3 py-2 text-sm text-left"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text">نوع جریان مالی</label>
                <HelpTip fieldKey="cat.kind" />
              </div>
              <select
                value={formKind}
                disabled={editingCategory !== null}
                onChange={(e) => {
                  setFormKind(e.target.value as CategoryKind);
                  setFormParentId('');
                }}
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm disabled:opacity-60"
              >
                <option value="EXPENSE">هزینه</option>
                <option value="INCOME">درآمد</option>
                <option value="REFUND">بازگشت وجه</option>
                <option value="FEE">کارمزد</option>
                <option value="TRANSFER">انتقال داخلی</option>
              </select>
              {editingCategory !== null && (
                <p className="mt-1 text-[11px] bm-text-subtle">
                  نوع دسته پس از ایجاد برای حفظ دقت گزارش‌ها ثابت می‌ماند.
                </p>
              )}
            </div>

            <div>
              <div className="mb-1.5 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text">
                  دسته والد <span className="font-normal bm-text-subtle">(اختیاری)</span>
                </label>
                <HelpTip fieldKey="cat.parentId" />
              </div>
              <select
                value={formParentId}
                onChange={(e) => setFormParentId(e.target.value)}
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
              >
                <option value="">دسته اصلی (بدون والد)</option>
                {parentOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nameFa}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t bm-border pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border bm-btn-secondary px-4 py-2 text-sm font-medium whitespace-nowrap"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bm-primary-btn px-4 py-2 text-sm font-medium whitespace-nowrap disabled:opacity-60"
            >
              {busy ? 'در حال ذخیره...' : editingCategory !== null ? 'ذخیره تغییرات' : 'ایجاد دسته'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deletingCategory !== null}
        title="حذف دسته‌بندی"
        description={`آیا از حذف دسته‌بندی «${deletingCategory?.nameFa ?? ''}» مطمئن هستید؟${deleteImpactSummary}`}
        confirmLabel="حذف دسته‌بندی"
        tone="danger"
        busy={busy}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeletingCategory(null)}
      />
    </div>
  );
}
