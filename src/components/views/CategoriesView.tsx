import { useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Category, CategoryKind } from '@bank-manager/types';
import { DEFAULT_SYSTEM_CATEGORY_TEMPLATES } from '@bank-manager/core';
import { useBankManager } from '../../context/BankManagerContext';
import { TRANSACTION_TYPE_LABEL_FA } from '../../utils/format';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Modal } from '../ui/Modal';

export function CategoriesView() {
  const { adapter, categories, categoryService, refreshAll, notify } = useBankManager();

  const [modalOpen, setModalOpen] = useState(false);
  const [nameFa, setNameFa] = useState('');
  const [kind, setKind] = useState<CategoryKind>('EXPENSE');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deletingCategory, setDeletingCategory] = useState<Category | null>(null);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await categoryService.createCategory({ nameFa, kind });
      await refreshAll();
      setNameFa('');
      setModalOpen(false);
      notify('دسته‌بندی جدید ذخیره شد.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ثبت دسته‌بندی ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  const handleInitDefaults = async () => {
    setBusy(true);
    try {
      const now = new Date().toISOString();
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
      }
      await refreshAll();
      notify('دسته‌های پایه بدون هیچ تراکنش ساختگی اضافه شدند.');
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

  const kinds: readonly CategoryKind[] = ['INCOME', 'EXPENSE', 'REFUND', 'FEE', 'TRANSFER'];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight bm-text">دسته‌بندی‌ها</h1>
          <p className="mt-1 text-sm bm-text-muted">
            مدیریت دسته‌بندی‌های درآمد، هزینه، بازگشت وجه، کارمزد و انتقال. دسته‌های سیستمی محافظت شده‌اند.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {categories.length === 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleInitDefaults()}
              className="rounded-lg border bm-btn-secondary px-4 py-2 text-sm font-medium whitespace-nowrap"
            >
              ایجاد دسته‌های پایه
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setError(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bm-primary-btn px-4 py-2 text-sm font-medium whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>دسته سفارشی</span>
          </button>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {kinds.map((k) => {
          const items = categories.filter((c) => c.kind === k);
          return (
            <section key={k} className="rounded-xl border bm-surface">
              <div className="border-b bm-border px-5 py-3.5">
                <h2 className="text-sm font-semibold bm-text">
                  {TRANSACTION_TYPE_LABEL_FA[k]} ({items.length})
                </h2>
              </div>
              {items.length === 0 ? (
                <p className="px-5 py-6 text-xs bm-text-subtle">دسته‌ای ثبت نشده است.</p>
              ) : (
                <ul className="divide-y bm-divider">
                  {items.map((cat) => (
                    <li key={cat.id} className="flex items-center justify-between px-5 py-3 text-sm">
                      <div>
                        <span className="font-medium bm-text">{cat.nameFa}</span>
                        <span className="mr-2 text-xs bm-text-subtle">
                          {cat.isSystem ? 'سیستمی' : 'سفارشی'}
                        </span>
                      </div>
                      {!cat.isSystem && (
                        <button
                          type="button"
                          onClick={() => setDeletingCategory(cat)}
                          aria-label={`حذف ${cat.nameFa}`}
                          className="rounded-md p-1.5 bm-text-subtle transition-colors hover:bg-[var(--bm-negative-soft)] hover:text-[var(--bm-negative)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      <Modal open={modalOpen} title="ایجاد دسته‌بندی سفارشی" onClose={() => setModalOpen(false)}>
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium bm-text-muted">نام دسته‌بندی</label>
            <input
              type="text"
              required
              value={nameFa}
              onChange={(e) => setNameFa(e.target.value)}
              placeholder="مثال: اشتراک نرم‌افزار"
              className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium bm-text-muted">نوع</label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as CategoryKind)}
              className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
            >
              <option value="EXPENSE">هزینه</option>
              <option value="INCOME">درآمد</option>
              <option value="REFUND">بازگشت وجه</option>
              <option value="FEE">کارمزد</option>
              <option value="TRANSFER">انتقال داخلی</option>
            </select>
          </div>
          {error && (
            <p className="rounded-lg border bm-negative-soft px-3 py-2 text-xs">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border bm-btn-secondary px-4 py-2 text-sm"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bm-primary-btn px-4 py-2 text-sm font-medium disabled:opacity-60"
            >
              ذخیره
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deletingCategory !== null}
        title="حذف دسته‌بندی"
        description={`آیا از حذف دسته‌بندی «${deletingCategory?.nameFa ?? ''}» مطمئن هستید؟`}
        confirmLabel="حذف"
        busy={busy}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeletingCategory(null)}
      />
    </div>
  );
}
