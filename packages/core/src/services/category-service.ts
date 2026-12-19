import type { Category, CategoryKind, CategoryRepository, EntityId } from '@bank-manager/types';
import { DomainRuleError } from '../errors';
import { type Clock, cryptoIdGenerator, type IdGenerator, systemClock } from '../ports';

export interface CreateCategoryInput {
  readonly nameFa: string;
  readonly nameEn?: string;
  readonly kind: CategoryKind;
  readonly parentId?: EntityId;
  readonly sortOrder?: number;
}

/**
 * Static taxonomy template (no financial amounts or transactions).
 * Used only when a user explicitly initializes a fresh local profile in Phase 4/7.
 */
export const DEFAULT_SYSTEM_CATEGORY_TEMPLATES: readonly {
  readonly nameFa: string;
  readonly nameEn: string;
  readonly kind: CategoryKind;
  readonly sortOrder: number;
}[] = [
  { nameFa: 'حقوق و دستمزد', nameEn: 'Salary', kind: 'INCOME', sortOrder: 10 },
  { nameFa: 'سایر درآمدها', nameEn: 'Other Income', kind: 'INCOME', sortOrder: 20 },
  { nameFa: 'خوراک و خرید روزانه', nameEn: 'Groceries & Food', kind: 'EXPENSE', sortOrder: 30 },
  { nameFa: 'حمل‌ونقل', nameEn: 'Transport', kind: 'EXPENSE', sortOrder: 40 },
  { nameFa: 'مسکن و قبوض', nameEn: 'Housing & Bills', kind: 'EXPENSE', sortOrder: 50 },
  { nameFa: 'بهداشت و درمان', nameEn: 'Healthcare', kind: 'EXPENSE', sortOrder: 60 },
  { nameFa: 'بازگشت وجه', nameEn: 'Refund', kind: 'REFUND', sortOrder: 70 },
  { nameFa: 'کارمزد بانکی', nameEn: 'Bank Fee', kind: 'FEE', sortOrder: 80 },
  { nameFa: 'انتقال بین‌حسابی', nameEn: 'Internal Transfer', kind: 'TRANSFER', sortOrder: 90 },
];

export interface CategoryServiceDeps {
  readonly categories: CategoryRepository;
  readonly clock?: Clock;
  readonly ids?: IdGenerator;
}

export class CategoryService {
  private readonly clock: Clock;
  private readonly ids: IdGenerator;

  constructor(private readonly deps: CategoryServiceDeps) {
    this.clock = deps.clock ?? systemClock;
    this.ids = deps.ids ?? cryptoIdGenerator;
  }

  async createCategory(input: CreateCategoryInput): Promise<Category> {
    const nameFa = input.nameFa.trim();
    if (nameFa.length === 0) {
      throw new DomainRuleError('VALIDATION_ERROR', 'Category name (Persian) is required.');
    }

    if (input.parentId !== undefined) {
      const parent = await this.deps.categories.getById(input.parentId);
      if (parent === null || parent.deletedAt !== undefined) {
        throw new DomainRuleError('NOT_FOUND', 'Parent category does not exist.');
      }
      if (parent.kind !== input.kind) {
        throw new DomainRuleError(
          'VALIDATION_ERROR',
          'Child category kind must match its parent category kind.',
        );
      }
    }

    const now = this.clock.nowIso();
    const category: Category = {
      id: this.ids.nextId(),
      nameFa,
      kind: input.kind,
      isSystem: false,
      sortOrder: input.sortOrder ?? 100,
      createdAt: now,
      updatedAt: now,
      ...(input.nameEn !== undefined && input.nameEn.trim().length > 0
        ? { nameEn: input.nameEn.trim() }
        : {}),
      ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
    };

    await this.deps.categories.upsert(category);
    return category;
  }

  async reparentCategory(categoryId: EntityId, newParentId: EntityId | null): Promise<Category> {
    const target = await this.deps.categories.getById(categoryId);
    if (target === null || target.deletedAt !== undefined) {
      throw new DomainRuleError('NOT_FOUND', 'Category not found.');
    }

    if (newParentId !== null) {
      if (newParentId === categoryId) {
        throw new DomainRuleError('CATEGORY_CYCLE', 'A category cannot be its own parent.');
      }

      const all = await this.deps.categories.listAll({ includeDeleted: false });
      const byId = new Map(all.map((c) => [c.id, c]));
      const parent = byId.get(newParentId);
      if (parent === undefined) {
        throw new DomainRuleError('NOT_FOUND', 'New parent category not found.');
      }
      if (parent.kind !== target.kind) {
        throw new DomainRuleError('VALIDATION_ERROR', 'Parent category kind mismatch.');
      }

      let cursor: EntityId | undefined = parent.parentId;
      while (cursor !== undefined) {
        if (cursor === categoryId) {
          throw new DomainRuleError(
            'CATEGORY_CYCLE',
            'Reparenting would introduce a cycle in the category hierarchy.',
          );
        }
        cursor = byId.get(cursor)?.parentId;
      }
    }

    const { parentId: _oldParent, ...base } = target;
    const updated: Category = {
      ...base,
      ...(newParentId !== null ? { parentId: newParentId } : {}),
      updatedAt: this.clock.nowIso(),
    };

    await this.deps.categories.upsert(updated);
    return updated;
  }

  async updateCategory(
    categoryId: EntityId,
    patch: {
      readonly nameFa?: string;
      readonly nameEn?: string | null;
      readonly parentId?: EntityId | null;
      readonly sortOrder?: number;
    },
  ): Promise<Category> {
    const target = await this.deps.categories.getById(categoryId);
    if (target === null || target.deletedAt !== undefined) {
      throw new DomainRuleError('NOT_FOUND', 'Category not found.');
    }

    const nextNameFa = patch.nameFa !== undefined ? patch.nameFa.trim() : target.nameFa;
    if (nextNameFa.length === 0) {
      throw new DomainRuleError('VALIDATION_ERROR', 'نام دسته‌بندی الزامی است.');
    }

    let nextParentId = target.parentId;
    if (patch.parentId !== undefined) {
      if (patch.parentId === null) {
        nextParentId = undefined;
      } else {
        if (patch.parentId === categoryId) {
          throw new DomainRuleError('CATEGORY_CYCLE', 'یک دسته نمی‌تواند والد خودش باشد.');
        }
        const all = await this.deps.categories.listAll({ includeDeleted: false });
        const byId = new Map(all.map((c) => [c.id, c]));
        const parent = byId.get(patch.parentId);
        if (parent === undefined) {
          throw new DomainRuleError('NOT_FOUND', 'دسته والد یافت نشد.');
        }
        if (parent.kind !== target.kind) {
          throw new DomainRuleError('VALIDATION_ERROR', 'نوع دسته والد باید با این دسته یکسان باشد.');
        }
        let cursor: EntityId | undefined = parent.parentId;
        while (cursor !== undefined) {
          if (cursor === categoryId) {
            throw new DomainRuleError(
              'CATEGORY_CYCLE',
              'انتخاب این والد باعث ایجاد حلقه در ساختار درختی می‌شود.',
            );
          }
          cursor = byId.get(cursor)?.parentId;
        }
        nextParentId = patch.parentId;
      }
    }

    const nextNameEn =
      patch.nameEn === null
        ? undefined
        : patch.nameEn !== undefined
          ? patch.nameEn.trim()
          : target.nameEn;

    const { parentId: _oldParent, nameEn: _oldNameEn, ...base } = target;
    const updated: Category = {
      ...base,
      nameFa: nextNameFa,
      sortOrder: patch.sortOrder ?? target.sortOrder,
      updatedAt: this.clock.nowIso(),
      ...(nextNameEn !== undefined && nextNameEn.length > 0 ? { nameEn: nextNameEn } : {}),
      ...(nextParentId !== undefined ? { parentId: nextParentId } : {}),
    };

    await this.deps.categories.upsert(updated);
    return updated;
  }

  async softDeleteCategory(categoryId: EntityId): Promise<void> {
    const target = await this.deps.categories.getById(categoryId);
    if (target === null || target.deletedAt !== undefined) {
      throw new DomainRuleError('NOT_FOUND', 'Category not found.');
    }
    if (target.isSystem) {
      throw new DomainRuleError(
        'SYSTEM_CATEGORY_PROTECTED',
        'System categories cannot be deleted.',
      );
    }

    const now = this.clock.nowIso();
    await this.deps.categories.upsert({
      ...target,
      deletedAt: now,
      updatedAt: now,
    });
  }
}
