import { useState } from 'react';
import { CheckCircle2, Download, Share, X } from 'lucide-react';
import { useBankManager } from '../../context/BankManagerContext';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  readonly variant?: 'sidebar' | 'settings';
}

export function PWAInstallButton({ variant = 'sidebar' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { notify } = useBankManager();
  const [showGuide, setShowGuide] = useState(false);

  if (variant === 'sidebar') {
    if (isInstalled) return null;
    if (!isInstallable && !isIOS) return null;

    return (
      <>
        <button
          type="button"
          onClick={() => {
            if (isInstallable) {
              void install();
            } else {
              setShowGuide(true);
            }
          }}
          className="flex w-full items-center justify-center gap-2 rounded-lg bm-primary-btn px-3 py-2 text-xs font-medium whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          <span>{isInstallable ? 'نصب اپلیکیشن' : 'راهنمای نصب روی آیفون'}</span>
        </button>

        {showGuide && <IOSInstallModal onClose={() => setShowGuide(false)} />}
      </>
    );
  }

  const handleDirectInstall = async () => {
    if (isInstalled) return;
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        notify('نصب اپلیکیشن Bank Manager آغاز شد.');
      }
      return;
    }
    if (isIOS) {
      setShowGuide(true);
      return;
    }
    notify('مرورگر پنجره نصب مستقیم را فعال نکرده است؛ از منوی مرورگر گزینه Install app را بزنید.');
  };

  // Settings variant: direct transparent foggy glassy install button (mobile-first, no guideline div)
  return (
    <>
      <div className="px-6 py-4">
        {isInstalled ? (
          <div className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border bm-positive-soft px-4 py-3 text-sm font-medium sm:w-auto sm:inline-flex">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>اپلیکیشن نصب شده است</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void handleDirectInstall()}
            className="bm-glass-install-btn flex min-h-12 w-full items-center justify-center gap-2.5 rounded-xl px-5 py-3 text-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bm-primary)] sm:w-auto sm:min-w-[14rem]"
          >
            {isIOS && !isInstallable ? (
              <Share className="h-4 w-4 shrink-0 bm-accent-text" />
            ) : (
              <Download className="h-4 w-4 shrink-0 bm-accent-text" />
            )}
            <span>{isIOS && !isInstallable ? 'نصب روی آیفون' : 'نصب مستقیم اپلیکیشن'}</span>
          </button>
        )}
      </div>

      {showGuide && <IOSInstallModal isIOS={isIOS} onClose={() => setShowGuide(false)} />}
    </>
  );
}

function IOSInstallModal({
  isIOS = true,
  onClose,
}: {
  readonly isIOS?: boolean;
  readonly onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
      dir="rtl"
    >
      <div
        className="w-full max-w-sm rounded-xl border bm-surface p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pwa-install-guide-title"
      >
        <div className="flex items-start justify-between gap-3">
          <h3 id="pwa-install-guide-title" className="text-sm font-semibold text-[var(--bm-text)]">
            {isIOS ? 'نصب روی آیفون و آیپد (Safari)' : 'نصب از طریق مرورگر موبایل'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن راهنما"
            className="rounded-md p-1 text-[var(--bm-text-muted)] hover:bg-[var(--bm-surface-muted)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ol className="mt-3 space-y-2.5 text-xs leading-6 text-[var(--bm-text-muted)]">
          {isIOS ? (
            <>
              <li>
                ۱. دکمه <strong className="text-[var(--bm-text)]">Share (اشتراک‌گذاری)</strong> را در نوار پایین مرورگر Safari بزنید.
              </li>
              <li>
                ۲. صفحه را به پایین اسکرول کرده و گزینه{' '}
                <strong className="text-[var(--bm-text)]">Add to Home Screen</strong> را انتخاب کنید.
              </li>
              <li>
                ۳. در نهایت روی <strong className="text-[var(--bm-text)]">Add</strong> بزنید تا اپلیکیشن با آیکون اختصاصی به صفحه اصلی اضافه شود.
              </li>
            </>
          ) : (
            <>
              <li>
                ۱. اپلیکیشن را در مرورگر <strong className="text-[var(--bm-text)]">Chrome</strong> یا{' '}
                <strong className="text-[var(--bm-text)]">Edge</strong> روی HTTPS باز کنید.
              </li>
              <li>
                ۲. از منوی سه‌نقطه مرورگر، گزینه{' '}
                <strong className="text-[var(--bm-text)]">Install app</strong> یا{' '}
                <strong className="text-[var(--bm-text)]">Add to Home screen</strong> را انتخاب کنید.
              </li>
              <li>
                ۳. پس از نصب، Bank Manager به صورت تمام‌صفحه و آفلاین روی دستگاه اجرا می‌شود.
              </li>
            </>
          )}
        </ol>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full rounded-lg bm-primary-btn py-2 text-xs font-medium"
        >
          متوجه شدم
        </button>
      </div>
    </div>
  );
}
