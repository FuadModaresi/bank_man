import { CloudOff, HardDriveDownload, RefreshCw } from 'lucide-react';
import { useBankManager } from '../../context/BankManagerContext';
import { usePwaOffline } from '../../hooks/usePwaOffline';
import { HelpTip } from './HelpTip';

function formatBytesFa(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '۰';
  const units = ['بایت', 'کیلوبایت', 'مگابایت', 'گیگابایت'] as const;
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const formatted = new Intl.NumberFormat('fa-IR', {
    maximumFractionDigits: unitIndex === 0 ? 0 : 1,
  }).format(value);
  return `${formatted} ${units[unitIndex] ?? 'بایت'}`;
}

type StatusTone = 'positive' | 'negative' | 'neutral';

function StatusRow({
  label,
  value,
  tone = 'neutral',
}: {
  readonly label: string;
  readonly value: string;
  readonly tone?: StatusTone;
}) {
  const valueClass =
    tone === 'positive'
      ? 'bm-positive-text'
      : tone === 'negative'
        ? 'bm-negative-text'
        : 'bm-text';
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="bm-text-muted">{label}</dt>
      <dd className={`font-medium ${valueClass}`}>{value}</dd>
    </div>
  );
}

/**
 * Settings panel showing real service-worker, offline-cache, and storage
 * persistence status for the mobile PWA.
 */
export function PWAOfflinePanel() {
  const { notify } = useBankManager();
  const {
    sw,
    storage,
    storageBusy,
    refreshStorage,
    persistStorage,
    checkForUpdate,
    applyUpdate,
  } = usePwaOffline();

  const handleCheckUpdate = async () => {
    const result = await checkForUpdate();
    if (result === 'UPDATE_FOUND') {
      notify('نسخه جدید برنامه پیدا شد و آماده به‌روزرسانی است.');
    } else if (result === 'UP_TO_DATE') {
      notify('برنامه به‌روز است؛ نسخه جدیدی وجود ندارد.');
    } else {
      notify('بررسی به‌روزرسانی در حال حاضر ممکن نیست.', 'error');
    }
  };

  const handlePersist = async () => {
    const persisted = await persistStorage();
    if (persisted) {
      notify('ذخیره‌سازی پایدار برای داده‌های محلی فعال شد.');
    } else {
      notify(
        'مرورگر درخواست ذخیره‌سازی پایدار را نپذیرفت؛ داده‌ها همچنان در IndexedDB محلی ذخیره می‌شوند.',
        'error',
      );
    }
  };

  return (
    <section className="rounded-xl border bm-surface p-6">
      <div className="flex items-start gap-2.5">
        <CloudOff className="mt-0.5 h-4 w-4 shrink-0 bm-accent-text" />
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold bm-text">پشتیبانی آفلاین و سرویس‌ورکر (PWA)</h2>
            <HelpTip fieldKey="settings.pwa" />
          </div>
          <p className="mt-1 text-xs leading-6 bm-text-muted">
            سرویس‌ورکر فقط پوسته برنامه، فونت‌ها و فایل‌های استاتیک را در حافظه کش دستگاه نگه می‌دارد تا اپلیکیشن روی موبایل بدون اینترنت هم باز شود. داده‌های مالی در IndexedDB رمزنگاری‌شده محلی می‌مانند و مسیرهای{' '}
            <span className="font-mono" dir="ltr">/api/</span> هرگز کش نمی‌شوند.
          </p>
        </div>
      </div>

      <dl className="mt-4 grid gap-3 border-t bm-border pt-4 text-xs sm:grid-cols-2">
        <StatusRow
          label="پشتیبانی مرورگر از سرویس‌ورکر"
          value={sw.supported ? 'بله' : 'خیر'}
          tone={sw.supported ? 'positive' : 'negative'}
        />
        <StatusRow
          label="ثبت سرویس‌ورکر"
          value={
            sw.registered
              ? 'انجام شد'
              : sw.registrationError !== null
                ? 'ناموفق'
                : 'در انتظار'
          }
          tone={sw.registered ? 'positive' : sw.registrationError !== null ? 'negative' : 'neutral'}
        />
        <StatusRow
          label="آماده برای اجرای آفلاین"
          value={sw.offlineReady ? 'بله' : 'خیر'}
          tone={sw.offlineReady ? 'positive' : 'neutral'}
        />
        <StatusRow
          label="به‌روزرسانی موجود"
          value={sw.updateAvailable ? 'نسخه جدید آماده است' : 'خیر'}
          tone={sw.updateAvailable ? 'positive' : 'neutral'}
        />
        <StatusRow
          label="ذخیره‌سازی پایدار مرورگر"
          value={
            !storage.supported
              ? 'پشتیبانی نمی‌شود'
              : storage.persisted
                ? 'فعال'
                : 'غیرفعال'
          }
          tone={storage.persisted ? 'positive' : 'neutral'}
        />
        <StatusRow
          label="حجم تقریبی داده‌های محلی"
          value={
            storage.estimate !== null
              ? `${formatBytesFa(storage.estimate.usageBytes)} از ${formatBytesFa(storage.estimate.quotaBytes)}`
              : '—'
          }
        />
      </dl>

      {sw.registrationError !== null && (
        <p className="mt-3 rounded-lg border bm-negative-soft px-3 py-2 text-xs leading-6">
          ثبت سرویس‌ورکر ناموفق بود؛ برنامه به‌صورت محلی کار می‌کند اما ممکن است بارگذاری مجدد آفلاین در دسترس نباشد.
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2 border-t bm-border pt-4">
        {sw.updateAvailable && (
          <button
            type="button"
            onClick={applyUpdate}
            className="inline-flex items-center gap-1.5 rounded-lg bm-primary-btn px-3.5 py-2 text-xs font-medium"
          >
            <HardDriveDownload className="h-3.5 w-3.5" />
            اعمال به‌روزرسانی و بازخوانی
          </button>
        )}
        <button
          type="button"
          onClick={() => void handleCheckUpdate()}
          disabled={!sw.registered}
          className="inline-flex items-center gap-1.5 rounded-lg border bm-btn-secondary px-3.5 py-2 text-xs font-medium disabled:opacity-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          بررسی به‌روزرسانی
        </button>
        <button
          type="button"
          onClick={() => void handlePersist()}
          disabled={!storage.supported || storage.persisted || storageBusy}
          className="inline-flex items-center gap-1.5 rounded-lg border bm-btn-secondary px-3.5 py-2 text-xs font-medium disabled:opacity-50"
        >
          <HardDriveDownload className="h-3.5 w-3.5" />
          {storageBusy
            ? 'در حال درخواست...'
            : storage.persisted
              ? 'ذخیره‌سازی پایدار فعال است'
              : 'درخواست ذخیره‌سازی پایدار'}
        </button>
        <button
          type="button"
          onClick={() => void refreshStorage()}
          className="rounded-lg border bm-btn-secondary px-3.5 py-2 text-xs font-medium"
        >
          بازخوانی آمار
        </button>
      </div>
    </section>
  );
}
