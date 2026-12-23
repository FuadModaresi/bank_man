import { Lock, Moon, Palette, ShieldCheck, Sun } from 'lucide-react';
import { getShirazTheme } from '../../config/shirazThemes';
import { useBankManager } from '../../context/BankManagerContext';
import { HelpTip } from '../ui/HelpTip';
import { PWAInstallButton } from '../ui/PWAInstallButton';
import { PWAOfflinePanel } from '../ui/PWAOfflinePanel';
import { ThemePicker } from '../ui/ThemePicker';

export function SettingsView({
  onNavigateLicense,
}: {
  readonly onNavigateLicense?: () => void;
}) {
  const {
    settings,
    updateSettings,
    themeId,
    setThemeId,
    colorMode,
    setColorMode,
    backupHistory,
    transactions,
    banks,
    accounts,
    licenseEvaluation,
  } = useBankManager();
  const activeTheme = getShirazTheme(themeId);

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight bm-text">تنظیمات و امنیت</h1>
          <HelpTip sectionKey="settings" variant="section" />
        </div>
        <p className="mt-1 text-sm bm-text-muted">
          تنظیمات نمایش محلی، وضعیت رمزنگاری مرورگر و وضعیت مجوز آفلاین.
        </p>
      </div>

      <section className="divide-y bm-divider rounded-xl border bm-surface">
        <div className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-medium bm-text">واحد پول نمایشی</p>
              <HelpTip fieldKey="settings.currency" />
            </div>
            <p className="text-xs bm-text-muted">
              ذخیره‌سازی داخلی همیشه به صورت عدد صحیح ریال (IRR) انجام می‌شود. در حالت تومان، مقادیر غیرمضرب ۱۰ بدون گرد کردن به ریال نمایش داده می‌شوند.
            </p>
          </div>
          <div className="flex gap-1 rounded-lg bm-seg-track p-1 shrink-0">
            <button
              type="button"
              onClick={() => void updateSettings({ displayCurrency: 'IRR' })}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                settings.displayCurrency === 'IRR' ? 'bm-seg-active' : 'bm-seg-idle'
              }`}
            >
              ریال (IRR)
            </button>
            <button
              type="button"
              onClick={() => void updateSettings({ displayCurrency: 'IRT' })}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                settings.displayCurrency === 'IRT' ? 'bm-seg-active' : 'bm-seg-idle'
              }`}
            >
              تومان (IRT)
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-medium bm-text">تقویم نمایشی</p>
              <HelpTip fieldKey="settings.calendar" />
            </div>
            <p className="text-xs bm-text-muted">
              تمامی تاریخ‌ها در دیتابیس به صورت استاندارد ISO 8601 ذخیره می‌شوند.
            </p>
          </div>
          <div className="flex gap-1 rounded-lg bm-seg-track p-1 shrink-0">
            <button
              type="button"
              onClick={() => void updateSettings({ calendarSystem: 'PERSIAN' })}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                settings.calendarSystem === 'PERSIAN' ? 'bm-seg-active' : 'bm-seg-idle'
              }`}
            >
              هجری شمسی
            </button>
            <button
              type="button"
              onClick={() => void updateSettings({ calendarSystem: 'GREGORIAN' })}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                settings.calendarSystem === 'GREGORIAN' ? 'bm-seg-active' : 'bm-seg-idle'
              }`}
            >
              میلادی
            </button>
          </div>
        </div>

        <PWAInstallButton variant="settings" />
      </section>

      <PWAOfflinePanel />

      {/* Shiraz Gardens Theme Palette Section */}
      <section className="rounded-xl border bm-surface p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 bm-accent-text" />
              <h2 className="text-sm font-semibold bm-text">
                پالت رنگ و تم (پارسه و باغ‌های تاریخی شیراز)
              </h2>
              <HelpTip fieldKey="settings.theme" />
            </div>
            <p className="mt-1 text-xs bm-text-muted">
              هر تم در دو حالت روشن (روز) و تاریک (شب) طراحی شده و فقط به عنوان ترجیح ظاهری ذخیره می‌شود.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="flex gap-1 rounded-lg bm-seg-track p-1" role="group" aria-label="حالت روشنایی">
              <button
                type="button"
                onClick={() => setColorMode('light')}
                aria-pressed={colorMode === 'light'}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                  colorMode === 'light' ? 'bm-seg-active' : 'bm-seg-idle'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                <span>روشن</span>
              </button>
              <button
                type="button"
                onClick={() => setColorMode('dark')}
                aria-pressed={colorMode === 'dark'}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                  colorMode === 'dark' ? 'bm-seg-active' : 'bm-seg-idle'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                <span>تاریک</span>
              </button>
            </div>
            <span className="text-xs font-medium bm-text-muted whitespace-nowrap">
              فعال: <strong className="bm-text">{activeTheme.nameFa}</strong>
            </span>
          </div>
        </div>

        <div className="mt-5">
          <ThemePicker value={themeId} colorMode={colorMode} onChange={setThemeId} />
        </div>
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        <section className="rounded-xl border bm-surface p-6">
          <div className="flex items-center gap-2 bm-text">
            <ShieldCheck className="h-4 w-4 bm-positive-text" />
            <h2 className="text-sm font-semibold">وضعیت ذخیره‌سازی محلی و امنیت</h2>
          </div>
          <dl className="mt-4 space-y-2.5 text-xs bm-text-muted">
            <div className="flex justify-between gap-2">
              <dt>موتور ذخیره‌سازی وب</dt>
              <dd className="font-mono bm-text" dir="ltr">IndexedDB / Dexie v2</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>استفاده از localStorage برای داده مالی</dt>
              <dd className="font-medium bm-positive-text">هرگز (غیرفعال)</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>رمزنگاری فیلدهای حساس (وب)</dt>
              <dd className="font-mono bm-text" dir="ltr">Web Crypto AES-256-GCM</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>کلید محلی</dt>
              <dd className="bm-text">غیرقابل استخراج (extractable: false)</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>آمار رکوردهای محلی</dt>
              <dd className="tabular-nums bm-text">
                {banks.length} بانک · {accounts.length} حساب · {transactions.length} تراکنش · {backupHistory.length} سابقه پشتیبان
              </dd>
            </div>
          </dl>
          <p className="mt-4 text-xs leading-5 bm-text-muted">
            تذکر امنیتی: مرورگر وب معادل سخت‌افزاری Android Keystore ندارد؛ برای انتقال امن میان دستگاه‌ها حتماً از پشتیبان رمزنگاری‌شده <span className="font-mono">.bmbackup</span> استفاده کنید.
          </p>
        </section>

        <section className="rounded-xl border bm-surface p-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 bm-text">
              <Lock className="h-4 w-4 bm-accent-text" />
              <h2 className="text-sm font-semibold">وضعیت اشتراک و لایسنس</h2>
            </div>
            {onNavigateLicense !== undefined && (
              <button
                type="button"
                onClick={onNavigateLicense}
                className="text-xs font-medium bm-accent-text hover:underline"
              >
                مدیریت حساب و لایسنس
              </button>
            )}
          </div>
          <p className="mt-3 text-xs leading-6 bm-text-muted">
            وضعیت فعلی تأیید آفلاین (<span className="font-mono">Ed25519</span>):{' '}
            <strong className="font-mono bm-text">{licenseEvaluation.status}</strong> · سطح مؤثر:{' '}
            <strong className="font-mono bm-text">{licenseEvaluation.effectiveTier}</strong>.
            انقضای اشتراک هرگز داده‌های مالی محلی را حذف یا مسدود نمی‌کند و دسترسی خواندن کامل همیشه حفظ می‌شود.
          </p>
          <div className="mt-4 space-y-2 border-t bm-border pt-3 text-xs bm-text-muted">
            <p><strong className="bm-text">Free:</strong> یک بانک، یک شماره موبایل، مدیریت پایه و پشتیبان‌گیری محلی.</p>
            <p><strong className="bm-text">Pro:</strong> چند بانک و حساب، گزارش‌های پیشرفته و امکانات تکمیلی.</p>
            <p><strong className="bm-text">Business:</strong> امکانات سازمانی و حسابداری توسعه‌یافته.</p>
            <p className="pt-1 bm-text-subtle">قیمت‌گذاری نهایی هنوز تعیین نشده است.</p>
          </div>
        </section>
      </div>
    </div>
  );
}
