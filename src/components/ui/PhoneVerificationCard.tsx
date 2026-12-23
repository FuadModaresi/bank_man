import { useEffect, useState, type FormEvent } from 'react';
import { BadgeCheck, Phone, Send, ShieldAlert, Smartphone } from 'lucide-react';
import type { UserAccountProfile } from '@bank-manager/types';
import { useBankManager } from '../../context/BankManagerContext';
import { HelpTip } from './HelpTip';

type SmsGatewayProvider = 'console' | 'kavenegar' | 'smsir' | 'mellipayamak' | 'twilio' | 'disabled';

interface GatewayStatusResponse {
  readonly provider: SmsGatewayProvider;
  readonly configured: boolean;
  readonly otpTtlSeconds: number;
  readonly resendCooldownSeconds: number;
  readonly maxVerifyAttempts: number;
}

interface RequestOtpResponse {
  readonly maskedPhone?: string;
  readonly resendAfterSeconds?: number;
  readonly provider?: string;
  readonly devCode?: string;
  readonly message?: string;
  readonly retryAfterSeconds?: number;
}

interface VerifyOtpResponse {
  readonly user?: UserAccountProfile;
  readonly message?: string;
  readonly remainingAttempts?: number;
}

const PROVIDER_LABELS: Record<SmsGatewayProvider, string> = {
  console: 'Console (حالت توسعه)',
  kavenegar: 'Kavenegar',
  smsir: 'SMS.ir',
  mellipayamak: 'Mellipayamak',
  twilio: 'Twilio',
  disabled: 'غیرفعال',
};

/**
 * Phone ownership verification via the server-side SMS gateway (OTP).
 *
 * Privacy: only the 6-digit verification code is sent through the gateway.
 * No banking SMS, amounts, balances, or transaction data ever reaches this flow.
 */
export function PhoneVerificationCard() {
  const { sessionUser, accessToken, setSession, notify } = useBankManager();

  const [gateway, setGateway] = useState<GatewayStatusResponse | null>(null);
  const [gatewayUnavailable, setGatewayUnavailable] = useState(false);
  const [phoneInput, setPhoneInput] = useState(sessionUser?.phoneNumber ?? '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'request' | 'verify' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [maskedPhone, setMaskedPhone] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch('/api/sms-gateway/status');
        if (!res.ok) {
          if (active) setGatewayUnavailable(true);
          return;
        }
        const json = (await res.json()) as GatewayStatusResponse;
        if (active) setGateway(json);
      } catch {
        if (active) setGatewayUnavailable(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const counting = cooldown > 0;
  useEffect(() => {
    if (!counting) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [counting]);

  if (sessionUser === null) return null;

  const handleRequestOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (accessToken === null) return;

    const trimmedPhone = phoneInput.trim();
    if (trimmedPhone.length === 0) {
      setError('شماره موبایل را وارد کنید.');
      return;
    }

    setBusy('request');
    setError(null);
    setNotice(null);
    setDevCode(null);

    try {
      const res = await fetch('/api/auth/phone/request-otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ phoneNumber: trimmedPhone }),
      });
      const json = (await res.json()) as RequestOtpResponse;
      if (!res.ok) {
        setError(json.message ?? 'ارسال کد تأیید ناموفق بود.');
        if (typeof json.retryAfterSeconds === 'number') {
          setCooldown(json.retryAfterSeconds);
        }
        return;
      }

      setMaskedPhone(json.maskedPhone ?? null);
      setCooldown(typeof json.resendAfterSeconds === 'number' ? json.resendAfterSeconds : 60);
      setNotice(
        `کد تأیید ۶ رقمی به شماره ${json.maskedPhone ?? 'ثبت‌شده'} ارسال شد. اعتبار کد محدود است.`,
      );
      setDevCode(typeof json.devCode === 'string' ? json.devCode : null);
      setCode('');
    } catch {
      setError('ارتباط با سرور برقرار نشد. برای دریافت کد تأیید به اینترنت نیاز است.');
    } finally {
      setBusy(null);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (accessToken === null) return;

    const trimmedCode = code.trim();
    if (!/^\d{6}$/.test(trimmedCode)) {
      setError('کد تأیید باید ۶ رقم باشد.');
      return;
    }

    setBusy('verify');
    setError(null);

    try {
      const res = await fetch('/api/auth/phone/verify-otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ code: trimmedCode }),
      });
      const json = (await res.json()) as VerifyOtpResponse;
      if (!res.ok || json.user === undefined) {
        const remaining =
          typeof json.remainingAttempts === 'number'
            ? ` (${json.remainingAttempts.toLocaleString('fa-IR')} تلاش باقی‌مانده)`
            : '';
        setError(`${json.message ?? 'تأیید کد ناموفق بود.'}${remaining}`);
        return;
      }

      setSession(json.user, accessToken);
      setError(null);
      setNotice('شماره موبایل با موفقیت تأیید شد.');
      setDevCode(null);
      setCode('');
      setCooldown(0);
      notify('شماره موبایل تأیید شد.');
    } catch {
      setError('ارتباط با سرور برقرار نشد. برای تأیید کد به اینترنت نیاز است.');
    } finally {
      setBusy(null);
    }
  };

  const gatewayConfigured = gateway?.configured ?? false;
  const sendDisabled = busy !== null || counting || phoneInput.trim().length === 0;

  return (
    <section className="rounded-xl border bm-surface p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-2.5">
          <Smartphone className="mt-0.5 h-4 w-4 shrink-0 bm-accent-text" />
          <div>
            <h2 className="text-sm font-semibold bm-text">تأیید شماره موبایل با درگاه پیامک</h2>
            <p className="mt-1 text-xs leading-6 bm-text-muted">
              کد تأیید ۶ رقمی فقط برای اثبات مالکیت شماره موبایل ارسال می‌شود؛ هیچ پیامک بانکی، مبلغ، موجودی یا داده مالی در پیام ارسالی قرار نمی‌گیرد و کدها فقط به‌صورت هش در حافظه سرور نگهداری می‌شوند.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {sessionUser.phoneVerified ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border bm-positive-soft px-3 py-1.5 text-xs font-medium">
              <BadgeCheck className="h-3.5 w-3.5" />
              شماره تأییدشده
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-lg border bm-warning-banner px-3 py-1.5 text-xs font-medium">
              <ShieldAlert className="h-3.5 w-3.5" />
              تأییدنشده
            </span>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 border-t bm-border pt-3 text-xs bm-text-muted">
        <span>
          شماره ثبت‌شده:{' '}
          <span className="font-mono bm-text" dir="ltr">
            {sessionUser.phoneNumber ?? '—'}
          </span>
        </span>
        <span>
          درگاه پیامک:{' '}
          <span className="bm-text">
            {gateway !== null
              ? PROVIDER_LABELS[gateway.provider] ?? gateway.provider
              : gatewayUnavailable
                ? 'نامشخص (سرور در دسترس نیست)'
                : 'در حال بررسی...'}
          </span>
        </span>
        {gateway !== null && (
          <span>
            وضعیت درگاه:{' '}
            <span className={gatewayConfigured ? 'bm-positive-text' : 'bm-negative-text'}>
              {gatewayConfigured ? 'آماده ارسال' : 'پیکربندی‌نشده'}
            </span>
          </span>
        )}
      </div>

      {gateway !== null && !gateway.configured && (
        <p className="mt-3 rounded-lg border bm-warning-banner px-3 py-2 text-xs leading-6">
          درگاه پیامک روی سرور پیکربندی نشده است؛ تا زمان تنظیم متغیرهای محیطی درگاه، ارسال کد تأیید ممکن نیست.
        </p>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        {/* Step 1 — request code */}
        <form onSubmit={(e) => void handleRequestOtp(e)} className="space-y-3">
          <div>
            <div className="mb-1 flex items-center gap-1.5">
              <label
                htmlFor="phone-verification-number"
                className="text-xs font-medium bm-text-muted"
              >
                شماره موبایل (۱)
              </label>
              <HelpTip fieldKey="otp.phoneNumber" />
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="phone-verification-number"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                dir="ltr"
                placeholder="09121234567"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border bm-input px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={sendDisabled}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bm-primary-btn px-4 py-2 text-xs font-medium whitespace-nowrap disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                <span>
                  {busy === 'request'
                    ? 'در حال ارسال...'
                    : counting
                      ? `ارسال مجدد تا ${cooldown.toLocaleString('fa-IR')} ثانیه`
                      : 'ارسال کد تأیید'}
                </span>
              </button>
            </div>
          </div>
          <p className="text-[11px] leading-5 bm-text-subtle">
            شماره به قالب استاندارد بین‌المللی (+98) تبدیل و از طریق درگاه انتخاب‌شده ارسال می‌شود. ارقام فارسی نیز پذیرفته می‌شوند.
          </p>
        </form>

        {/* Step 2 — verify code */}
        <form onSubmit={(e) => void handleVerifyOtp(e)} className="space-y-3">
          <div>
            <div className="mb-1 flex items-center gap-1.5">
              <label
                htmlFor="phone-verification-code"
                className="text-xs font-medium bm-text-muted"
              >
                کد تأیید ۶ رقمی (۲)
              </label>
              <HelpTip fieldKey="otp.code" />
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="phone-verification-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                dir="ltr"
                placeholder="------"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                className="min-w-0 flex-1 rounded-lg border bm-input px-3 py-2 text-center font-mono text-sm tracking-[0.4em]"
              />
              <button
                type="submit"
                disabled={busy !== null || code.trim().length !== 6}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border bm-btn-secondary px-4 py-2 text-xs font-medium whitespace-nowrap disabled:opacity-60"
              >
                <Phone className="h-3.5 w-3.5" />
                <span>{busy === 'verify' ? 'در حال بررسی...' : 'تأیید کد'}</span>
              </button>
            </div>
          </div>
          {maskedPhone !== null && (
            <p className="text-[11px] leading-5 bm-text-subtle">
              کد ارسال‌شده برای <span className="font-mono" dir="ltr">{maskedPhone}</span> را وارد کنید.
            </p>
          )}
        </form>
      </div>

      {notice !== null && (
        <p className="mt-4 rounded-lg border bm-positive-soft px-3 py-2 text-xs leading-6">
          {notice}
        </p>
      )}

      {devCode !== null && (
        <div className="mt-3 flex flex-col gap-2 rounded-lg border bm-warning-banner px-3 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between">
          <span className="leading-6">
            کد آزمایشی محیط توسعه (فقط برای درگاه Console):{' '}
            <strong className="font-mono text-sm tracking-widest" dir="ltr">
              {devCode}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => setCode(devCode)}
            className="self-start rounded-md border bm-btn-secondary px-2.5 py-1 text-[11px] font-medium sm:self-auto"
          >
            قرار دادن کد در فرم
          </button>
        </div>
      )}

      {error !== null && (
        <p className="mt-4 rounded-lg border bm-negative-soft px-3 py-2 text-xs leading-6">
          {error}
        </p>
      )}
    </section>
  );
}
