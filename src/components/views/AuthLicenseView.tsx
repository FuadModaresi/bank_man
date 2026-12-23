import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  KeyRound,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import type {
  PinnedLicensePublicKey,
  RegisteredDevice,
  SignedLicenseEnvelope,
  SubscriptionTier,
  UserAccountProfile,
} from '@bank-manager/types';
import { WebCryptoEd25519LicenseVerifier } from '@bank-manager/security';
import { useBankManager } from '../../context/BankManagerContext';
import { formatDateForSettings } from '../../utils/format';
import { HelpTip } from '../ui/HelpTip';
import { PhoneVerificationCard } from '../ui/PhoneVerificationCard';

const LICENSE_STATUS_LABEL_FA = {
  ACTIVE: 'معتبر و فعال (امضای آفلاین تأیید شده)',
  EXPIRED_READ_ACCESS_PRESERVED: 'منقضی‌شده (دسترسی خواندن محلی حفظ است)',
  INVALID_SIGNATURE: 'امضای دیجیتال نامعتبر',
  UNCONFIGURED: 'لایسنسی در دستگاه ذخیره نشده است',
} as const;

function generateRandomFingerprintHex(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return `web-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export function AuthLicenseView() {
  const {
    settings,
    sessionUser,
    accessToken,
    storedLicense,
    licenseEvaluation,
    setSession,
    saveAndVerifyLicense,
    reverifyStoredLicenseOffline,
    clearCachedLicense,
    notify,
  } = useBankManager();

  const [authMode, setAuthMode] = useState<'login' | 'register'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [devices, setDevices] = useState<readonly RegisteredDevice[]>([]);
  const [deviceLabel, setDeviceLabel] = useState('مرورگر وب فعلی');
  const [devicesBusy, setDevicesBusy] = useState(false);
  const [licenseBusy, setLicenseBusy] = useState(false);
  const [tamperTestMessage, setTamperTestMessage] = useState<string | null>(null);

  const fetchDevices = useCallback(async (token: string) => {
    setDevicesBusy(true);
    try {
      const res = await fetch('/api/devices', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const json = (await res.json()) as { devices: RegisteredDevice[] };
      setDevices(json.devices);
    } finally {
      setDevicesBusy(false);
    }
  }, []);

  useEffect(() => {
    if (accessToken !== null) {
      void fetchDevices(accessToken);
    } else {
      setDevices([]);
    }
  }, [accessToken, fetchDevices]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);

    try {
      const endpoint = authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const bodyPayload =
        authMode === 'register'
          ? {
              email: email.trim(),
              password,
              ...(displayName.trim().length > 0 ? { displayName: displayName.trim() } : {}),
              ...(phoneNumber.trim().length > 0 ? { phoneNumber: phoneNumber.trim() } : {}),
            }
          : {
              email: email.trim(),
              password,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });

      const data = (await res.json()) as {
        message?: string;
        accessToken?: string;
        user?: UserAccountProfile;
        licenseEnvelope?: SignedLicenseEnvelope;
        publicKey?: PinnedLicensePublicKey;
      };

      if (!res.ok || data.accessToken === undefined || data.user === undefined) {
        setAuthError(data.message ?? 'خطا در برقراری ارتباط با سرویس هویت.');
        return;
      }

      setSession(data.user, data.accessToken);
      setPassword('');

      if (data.licenseEnvelope !== undefined && data.publicKey !== undefined) {
        await saveAndVerifyLicense(data.licenseEnvelope, data.publicKey);
      }

      notify(authMode === 'register' ? 'حساب ساخته شد و لایسنس اولیه به‌صورت آفلاین تأیید شد.' : 'ورود با موفقیت انجام شد.');
    } catch {
      setAuthError('ارتباط با سرور محلی برقرار نشد. بررسی کنید سرور در حال اجرا باشد.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    if (accessToken !== null) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}` },
        });
      } catch {
        // Clear memory session regardless of network availability.
      }
    }
    setSession(null, null);
    setDevices([]);
    notify('نشست کاربری از حافظه پاک شد. داده‌های مالی محلی دست‌نخورده باقی ماندند.');
  };

  const handleRegisterCurrentDevice = async (e: FormEvent) => {
    e.preventDefault();
    if (accessToken === null) return;
    setDevicesBusy(true);
    try {
      const res = await fetch('/api/devices', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          deviceLabel: deviceLabel.trim() || 'مرورگر وب',
          platform: 'WEB',
          deviceFingerprint: generateRandomFingerprintHex(),
        }),
      });
      const json = (await res.json()) as { message?: string };
      if (!res.ok) {
        notify(json.message ?? 'ثبت دستگاه ناموفق بود.', 'error');
        return;
      }
      await fetchDevices(accessToken);
      notify('دستگاه در فهرست حساب شما ثبت شد.');
    } finally {
      setDevicesBusy(false);
    }
  };

  const handleRevokeDevice = async (deviceId: string) => {
    if (accessToken === null) return;
    setDevicesBusy(true);
    try {
      const res = await fetch(`/api/devices/${encodeURIComponent(deviceId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) {
        notify('لغو دستگاه ناموفق بود.', 'error');
        return;
      }
      await fetchDevices(accessToken);
      notify('دستگاه مورد نظر لغو شد.');
    } finally {
      setDevicesBusy(false);
    }
  };

  const handleIssueLicense = async (tier: SubscriptionTier) => {
    if (accessToken === null) return;
    setLicenseBusy(true);
    setTamperTestMessage(null);
    try {
      const res = await fetch('/api/licenses/issue', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ tier, durationDays: tier === 'FREE' ? 365 : 30 }),
      });
      const json = (await res.json()) as {
        message?: string;
        licenseEnvelope?: SignedLicenseEnvelope;
        publicKey?: PinnedLicensePublicKey;
      };
      if (!res.ok || json.licenseEnvelope === undefined || json.publicKey === undefined) {
        notify(json.message ?? 'صدور لایسنس ناموفق بود.', 'error');
        return;
      }
      const evaluation = await saveAndVerifyLicense(json.licenseEnvelope, json.publicKey);
      notify(
        `لایسنس ${tier} صادر و به‌صورت آفلاین بررسی شد (وضعیت: ${evaluation.status}).`,
      );
    } finally {
      setLicenseBusy(false);
    }
  };

  const handleRefreshFromServer = async () => {
    if (accessToken === null) return;
    setLicenseBusy(true);
    try {
      const res = await fetch('/api/licenses/current', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const json = (await res.json()) as {
        licenseEnvelope?: SignedLicenseEnvelope | null;
        publicKey?: PinnedLicensePublicKey;
      };
      if (!res.ok || json.publicKey === undefined || json.licenseEnvelope == null) {
        notify('لایسنس فعالی روی سرور یافت نشد.', 'error');
        return;
      }
      await saveAndVerifyLicense(json.licenseEnvelope, json.publicKey);
      notify('آخرین لایسنس امضاشده دریافت و به‌صورت آفلاین تأیید شد.');
    } finally {
      setLicenseBusy(false);
    }
  };

  const handleOfflineVerify = async () => {
    setTamperTestMessage(null);
    const result = await reverifyStoredLicenseOffline();
    notify(`بررسی آفلاین انجام شد: ${LICENSE_STATUS_LABEL_FA[result.status]}`);
  };

  const handleTamperRejectionTest = async () => {
    if (storedLicense === null) return;
    const verifier = new WebCryptoEd25519LicenseVerifier(storedLicense.pinnedPublicKey);
    const alteredPayload = storedLicense.envelope.payloadJson.includes('"FREE"')
      ? storedLicense.envelope.payloadJson.replace('"FREE"', '"PRO"')
      : storedLicense.envelope.payloadJson.replace('"PRO"', '"BUSINESS"');

    const result = await verifier.verify({
      payloadJson: alteredPayload,
      signatureBase64: storedLicense.envelope.signatureBase64,
    });
    setTamperTestMessage(
      result.valid
        ? 'خطای غیرمنتظره: نسخه دست‌کاری‌شده پذیرفته شد.'
        : `تأیید شد — نسخه دست‌کاری‌شده رد شد (${result.status}): ${result.reason ?? ''}`,
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight bm-text">حساب کاربری و لایسنس آفلاین</h1>
          <HelpTip sectionKey="license" variant="section" />
        </div>
        <p className="mt-1 text-sm bm-text-muted">
          سرور فقط هویت حساب، دستگاه‌های ثبت‌شده و امضای دیجیتال <span className="font-mono">Ed25519</span> لایسنس را نگهداری می‌کند؛ هیچ پیامک یا داده مالی ارسال نمی‌شود.
        </p>
      </div>

      {/* Offline Verified License Status Card */}
      <section className="rounded-xl border bm-surface p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 bm-text">
              {licenseEvaluation.status === 'ACTIVE' ? (
                <ShieldCheck className="h-5 w-5 bm-positive-text" />
              ) : licenseEvaluation.status === 'INVALID_SIGNATURE' ? (
                <ShieldAlert className="h-5 w-5 bm-negative-text" />
              ) : (
                <KeyRound className="h-5 w-5 bm-accent-text" />
              )}
              <h2 className="text-base font-semibold">وضعیت لایسنس (تأیید آفلاین در مرورگر)</h2>
            </div>
            <p className="text-sm bm-text">{LICENSE_STATUS_LABEL_FA[licenseEvaluation.status]}</p>
            <p className="text-xs bm-text-muted">
              سطح مؤثر: <span className="font-mono font-medium bm-text">{licenseEvaluation.effectiveTier}</span>
              {' · '}
              دسترسی خواندن داده محلی: <strong className="bm-positive-text">همیشه فعال</strong>
              {' · '}
              پشتیبان‌گیری: <strong className="bm-positive-text">همیشه فعال</strong>
            </p>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleOfflineVerify()}
              className="inline-flex items-center gap-1.5 rounded-lg border bm-btn-secondary px-3 py-1.5 text-xs font-medium"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>بررسی آفلاین</span>
            </button>
            {storedLicense !== null && (
              <>
                <button
                  type="button"
                  onClick={() => void handleTamperRejectionTest()}
                  className="rounded-lg border bm-btn-secondary px-3 py-1.5 text-xs font-medium"
                >
                  آزمایش رد دست‌کاری
                </button>
                <button
                  type="button"
                  onClick={() => void clearCachedLicense()}
                  className="rounded-lg border bm-negative-soft px-3 py-1.5 text-xs font-medium hover:opacity-90"
                >
                  حذف کش محلی
                </button>
              </>
            )}
          </div>
        </div>

        <dl className="mt-5 grid gap-3 border-t bm-border pt-4 text-xs bm-text-muted sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="bm-text-subtle">سقف بانک‌ها</dt>
            <dd className="mt-1 font-medium bm-text tabular-nums">
              {licenseEvaluation.entitlements.maxBanks === null
                ? 'نامحدود'
                : `${licenseEvaluation.entitlements.maxBanks} بانک`}
            </dd>
          </div>
          <div>
            <dt className="bm-text-subtle">سقف موبایل اندروید</dt>
            <dd className="mt-1 font-medium bm-text tabular-nums">
              {licenseEvaluation.entitlements.maxMobileDevices} دستگاه
            </dd>
          </div>
          <div>
            <dt className="bm-text-subtle">گزارش‌های پیشرفته</dt>
            <dd className="mt-1 font-medium bm-text">
              {licenseEvaluation.entitlements.advancedReports ? 'فعال' : 'غیرفعال'}
            </dd>
          </div>
          <div>
            <dt className="bm-text-subtle">امکانات Business</dt>
            <dd className="mt-1 font-medium bm-text">
              {licenseEvaluation.entitlements.businessFeatures ? 'فعال' : 'غیرفعال'}
            </dd>
          </div>
        </dl>

        {storedLicense !== null && (
          <div className="mt-4 space-y-1 border-t bm-border pt-3 text-xs bm-text-muted">
            <p>
              شناسه کلید امضا:{' '}
              <span className="font-mono bm-text" dir="ltr">
                {storedLicense.pinnedPublicKey.keyId}
              </span>
              {storedLicense.pinnedPublicKey.ephemeralDevKey
                ? ' · کلید موقت توسعه (برای تولید، کلید دائمی در متغیر محیطی سرور تنظیم شود)'
                : ' · کلید تولیدی'}
            </p>
            {licenseEvaluation.payload !== undefined && (
              <p>
                اعتبار:{' '}
                <span className="tabular-nums">
                  {formatDateForSettings(licenseEvaluation.payload.issuedAt, settings.calendarSystem)}
                </span>
                {' تا '}
                <span className="tabular-nums">
                  {formatDateForSettings(licenseEvaluation.payload.expiresAt, settings.calendarSystem)}
                </span>
              </p>
            )}
          </div>
        )}

        {tamperTestMessage !== null && (
          <p className="mt-4 rounded-lg border bm-border bm-surface-muted px-3 py-2 text-xs bm-text">
            {tamperTestMessage}
          </p>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Identity / Session Panel */}
        <section className="rounded-xl border bm-surface p-6">
          <h2 className="text-sm font-semibold bm-text">
            {sessionUser === null ? 'ورود یا ایجاد حساب کاربری' : 'حساب کاربری فعال'}
          </h2>
          <p className="mt-1 text-xs bm-text-muted">
            توکن نشست فقط در حافظه موقت مرورگر نگهداری می‌شود و هرگز در <span className="font-mono">localStorage</span> ذخیره نمی‌گردد.
          </p>

          {sessionUser === null ? (
            <form onSubmit={(e) => void handleAuthSubmit(e)} className="mt-5 space-y-4">
              <div className="flex gap-1 rounded-lg bm-seg-track p-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setAuthError(null);
                  }}
                  className={`flex-1 rounded-md py-1.5 text-xs font-medium ${
                    authMode === 'register' ? 'bm-seg-active' : 'bm-seg-idle'
                  }`}
                >
                  ثبت‌نام
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError(null);
                  }}
                  className={`flex-1 rounded-md py-1.5 text-xs font-medium ${
                    authMode === 'login' ? 'bm-seg-active' : 'bm-seg-idle'
                  }`}
                >
                  ورود
                </button>
              </div>

              <div>
                <div className="mb-1 flex items-center gap-1.5">
                  <label className="text-xs font-medium bm-text-muted">ایمیل</label>
                  <HelpTip fieldKey="auth.email" />
                </div>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  dir="ltr"
                  placeholder="name@example.com"
                  className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center gap-1.5">
                  <label className="text-xs font-medium bm-text-muted">
                    رمز عبور {authMode === 'register' ? '(حداقل ۱۰ کاراکتر)' : ''}
                  </label>
                  <HelpTip fieldKey="auth.password" />
                </div>
                <input
                  type="password"
                  required
                  minLength={authMode === 'register' ? 10 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  dir="ltr"
                  className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
                />
              </div>

              {authMode === 'register' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 flex items-center gap-1.5">
                      <label className="text-xs font-medium bm-text-muted">
                        نام نمایشی (اختیاری)
                      </label>
                      <HelpTip fieldKey="auth.displayName" />
                    </div>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex items-center gap-1.5">
                      <label className="text-xs font-medium bm-text-muted">
                        شماره موبایل (اختیاری)
                      </label>
                      <HelpTip fieldKey="auth.phone" />
                    </div>
                    <input
                      type="tel"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      dir="ltr"
                      placeholder="+98912..."
                      className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}

              {authError !== null && (
                <p className="rounded-lg border bm-negative-soft px-3 py-2 text-xs">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="w-full rounded-lg bm-primary-btn px-4 py-2.5 text-sm font-medium disabled:opacity-60"
              >
                {authBusy ? 'در حال ارسال...' : authMode === 'register' ? 'ایجاد حساب و دریافت لایسنس Free' : 'ورود به حساب'}
              </button>
            </form>
          ) : (
            <div className="mt-5 space-y-5">
              <dl className="space-y-2.5 text-xs bm-text-muted">
                <div className="flex justify-between gap-2">
                  <dt>ایمیل</dt>
                  <dd className="font-mono bm-text" dir="ltr">{sessionUser.email}</dd>
                </div>
                {sessionUser.displayName !== undefined && (
                  <div className="flex justify-between gap-2">
                    <dt>نام نمایشی</dt>
                    <dd className="bm-text">{sessionUser.displayName}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <dt>شناسه حساب</dt>
                  <dd className="font-mono bm-text truncate max-w-[200px]" dir="ltr">
                    {sessionUser.id}
                  </dd>
                </div>
              </dl>

              <div className="space-y-2 border-t bm-border pt-4">
                <p className="text-xs font-medium bm-text-muted">
                  صدور و بروزرسانی لایسنس امضاشده (محیط آزمایشی بدون پرداخت)
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={licenseBusy}
                    onClick={() => void handleIssueLicense('FREE')}
                    className="rounded-lg border bm-btn-secondary px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                  >
                    صدور Free
                  </button>
                  <button
                    type="button"
                    disabled={licenseBusy}
                    onClick={() => void handleIssueLicense('PRO')}
                    className="rounded-lg border bm-btn-secondary px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                  >
                    آزمایشی Pro
                  </button>
                  <button
                    type="button"
                    disabled={licenseBusy}
                    onClick={() => void handleIssueLicense('BUSINESS')}
                    className="rounded-lg border bm-btn-secondary px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                  >
                    آزمایشی Business
                  </button>
                  <button
                    type="button"
                    disabled={licenseBusy}
                    onClick={() => void handleRefreshFromServer()}
                    className="rounded-lg border bm-btn-secondary px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                  >
                    دریافت مجدد از سرور
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-1.5 rounded-lg border bm-btn-secondary px-3.5 py-2 text-xs font-medium"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>خروج از حساب</span>
              </button>
            </div>
          )}
        </section>

        {/* Registered Devices Panel */}
        <section className="rounded-xl border bm-surface p-6">
          <div className="flex items-center gap-2 bm-text">
            <Smartphone className="h-4 w-4 bm-accent-text" />
            <h2 className="text-sm font-semibold">دستگاه‌های ثبت‌شده</h2>
          </div>
          <p className="mt-1 text-xs bm-text-muted">
            فقط متادیتای نام دستگاه و اثرانگشت غیرحساس ذخیره می‌شود. قیمت‌گذاری نهایی اشتراک‌ها هنوز تعیین نشده است.
          </p>

          {sessionUser === null ? (
            <p className="mt-8 text-center text-sm bm-text-subtle">
              برای مشاهده یا ثبت دستگاه‌ها، ابتدا وارد حساب کاربری شوید.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              <form
                onSubmit={(e) => void handleRegisterCurrentDevice(e)}
                className="flex flex-col gap-2 sm:flex-row sm:items-center"
              >
                <div className="flex flex-1 items-center gap-2">
                  <input
                    type="text"
                    value={deviceLabel}
                    onChange={(e) => setDeviceLabel(e.target.value)}
                    placeholder="نام دستگاه (مثال: مرورگر دفتر)"
                    className="flex-1 rounded-lg border bm-input px-3 py-2 text-sm"
                  />
                  <HelpTip fieldKey="auth.deviceLabel" />
                </div>
                <button
                  type="submit"
                  disabled={devicesBusy}
                  className="rounded-lg bm-primary-btn px-4 py-2 text-xs font-medium disabled:opacity-60 whitespace-nowrap"
                >
                  ثبت مرورگر فعلی
                </button>
              </form>

              {devices.length === 0 ? (
                <p className="py-6 text-center text-xs bm-text-subtle">
                  هنوز دستگاهی ثبت نشده است.
                </p>
              ) : (
                <div className="divide-y bm-divider border-t bm-border">
                  {devices.map((device) => (
                    <div
                      key={device.id}
                      className="flex items-center justify-between gap-3 py-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium bm-text truncate">{device.deviceLabel}</p>
                        <p className="mt-0.5 bm-text-muted">
                          {device.platform} ·{' '}
                          {device.revokedAt !== undefined ? 'لغوشده' : 'فعال'} ·{' '}
                          <span className="tabular-nums">
                            {formatDateForSettings(device.lastSeenAt, settings.calendarSystem)}
                          </span>
                        </p>
                      </div>
                      {device.revokedAt === undefined && (
                        <button
                          type="button"
                          onClick={() => void handleRevokeDevice(device.id)}
                          disabled={devicesBusy}
                          aria-label="لغو دسترسی دستگاه"
                          className="rounded-md p-1.5 bm-text-subtle hover:bg-[var(--bm-negative-soft)] hover:text-[var(--bm-negative)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {sessionUser !== null && <PhoneVerificationCard />}
    </div>
  );
}
