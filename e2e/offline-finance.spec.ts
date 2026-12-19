import { expect, test } from '@playwright/test';

test.describe('Bank Manager offline-first E2E', () => {
  test('starts cleanly with zero fake financial data, persists offline in IndexedDB, and never uses localStorage for financial records', async ({
    page,
    context,
  }) => {
    await page.goto('/');

    // 1. Clean empty start with zero hardcoded fake balances
    await expect(page.getByRole('heading', { name: 'داشبورد مالی' })).toBeVisible();
    await expect(page.getByText('هنوز تراکنشی ثبت نشده است')).toBeVisible();

    // 2. Simulate full offline mode after initial load
    await context.setOffline(true);

    // 3. Create a bank and account strictly offline
    await page.getByRole('button', { name: 'بانک‌ها و حساب‌ها' }).click();
    await page.getByRole('button', { name: 'بانک جدید' }).click();
    await page.getByPlaceholder('مثال: بانک ملی').fill('بانک تست آفلاین');
    await page.getByRole('button', { name: 'ذخیره بانک' }).click();
    await expect(page.getByText('بانک تست آفلاین')).toBeVisible();

    await page.getByRole('button', { name: 'حساب جدید' }).click();
    await page.getByPlaceholder('مثال: حساب جاری اصلی').fill('حساب جاری تست');
    await page.getByRole('button', { name: 'ذخیره حساب' }).click();
    await expect(page.getByText('حساب جاری تست')).toBeVisible();

    // 4. Record a manual transaction using Persian numerals offline
    await page.getByRole('button', { name: 'تراکنش جدید' }).click();
    await page.getByPlaceholder('مثال: 250000').fill('۲۵۰۰۰۰');
    await page.getByPlaceholder('شرح کوتاه تراکنش').fill('ثبت آفلاین تست');
    await page.getByRole('button', { name: 'ثبت تراکنش' }).click();
    await expect(page.getByText('ثبت آفلاین تست')).toBeVisible();

    // 5. Verify localStorage holds ZERO financial records (only optional UI theme/mode preferences allowed)
    const localStorageKeys = await page.evaluate(() => Object.keys(window.localStorage));
    const allowedUiKeys = new Set(['bm_ui_theme_id', 'bm_ui_color_mode']);
    expect(localStorageKeys.filter((k) => !allowedUiKeys.has(k))).toHaveLength(0);

    // 6. Verify honest offline license state keeps read access enabled
    await page.getByRole('button', { name: 'حساب و لایسنس' }).click();
    await expect(page.getByText('لایسنسی در دستگاه ذخیره نشده است')).toBeVisible();
    await expect(page.getByText('همیشه فعال').first()).toBeVisible();

    // 7. Reconnect to reload app bundle, verify IndexedDB persisted data
    await context.setOffline(false);
    await page.reload();
    await page.getByRole('button', { name: 'تراکنش‌ها' }).click();
    await expect(page.getByText('ثبت آفلاین تست')).toBeVisible();
  });
});
