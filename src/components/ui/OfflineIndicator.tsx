import { useState } from 'react';
import { RefreshCw, WifiOff, X } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { usePwaOffline } from '../../hooks/usePwaOffline';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  const { sw, applyUpdate } = usePwaOffline();
  const [updateDismissed, setUpdateDismissed] = useState(false);

  return (
    <>
      {sw.updateAvailable && !updateDismissed && (
        <div
          role="status"
          className="fixed left-4 right-4 top-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-lg border bm-surface px-3.5 py-2.5 text-xs shadow-md sm:left-auto sm:right-5"
        >
          <div className="flex min-w-0 items-center gap-2">
            <RefreshCw className="h-3.5 w-3.5 shrink-0 bm-accent-text" />
            <span className="leading-5">نسخه جدید Bank Manager آماده است.</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={applyUpdate}
              className="rounded-md bm-primary-btn px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap"
            >
              به‌روزرسانی
            </button>
            <button
              type="button"
              onClick={() => setUpdateDismissed(true)}
              aria-label="بستن اعلان به‌روزرسانی"
              className="rounded-md p-1 bm-text-muted hover:bg-[var(--bm-surface-muted)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-20 right-4 z-50 flex items-center gap-2 rounded-lg border bm-warning-banner px-3.5 py-2 text-xs font-medium shadow-md lg:bottom-5 lg:right-5"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>
            {sw.supported && !sw.offlineReady
              ? 'حالت آفلاین — پس از بارگذاری نخست آنلاین، برنامه بدون اینترنت باز می‌شود'
              : 'حالت آفلاین — داده‌های محلی در دسترس است'}
          </span>
        </div>
      )}
    </>
  );
}
