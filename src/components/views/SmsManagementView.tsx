import { Smartphone } from 'lucide-react';
import { getRegisteredBankParsers } from '@bank-manager/parser';
import { useBankManager } from '../../context/BankManagerContext';
import { HelpTip } from '../ui/HelpTip';

export function SmsManagementView() {
  const { banks, rawSmsMessages, smsCapabilities, smsQueueStatus } = useBankManager();
  const parserStrategies = getRegisteredBankParsers();

  const failedMessages = rawSmsMessages.filter((m) => m.processingStatus === 'FAILED');
  const reviewMessages = rawSmsMessages.filter((m) => m.processingStatus === 'NEEDS_REVIEW');

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight bm-text">مدیریت پیامک بانکی</h1>
          <HelpTip sectionKey="sms" variant="section" />
        </div>
        <p className="mt-1 text-sm bm-text-muted">
          وضعیت واقعی دسترسی پیامک در پلتفرم فعلی، سرشماره‌های بانکی تعریف‌شده و صف پردازش محلی.
        </p>
      </div>

      {/* Honest Platform Capability Report */}
      <section className="rounded-xl border bm-surface p-6">
        <div className="flex items-start gap-3">
          <Smartphone className="mt-0.5 h-5 w-5 shrink-0 bm-accent-text" />
          <div className="space-y-2">
            <h2 className="text-sm font-semibold bm-text">وضعیت پلتفرم فعلی</h2>
            <p className="text-sm leading-6 bm-text-muted">
              {smsCapabilities?.message ?? 'در حال بررسی قابلیت محیط اجرا...'}
            </p>
            <div className="flex flex-wrap gap-x-6 gap-y-2 pt-2 text-xs bm-text-muted">
              <span>
                پلتفرم: <span className="font-mono bm-text">{smsCapabilities?.platform ?? '—'}</span>
              </span>
              <span>
                دریافت زنده پیامک: {smsCapabilities?.supportsLiveSmsCollection ? 'فعال' : 'پشتیبانی نمی‌شود'}
              </span>
              <span>
                خواندن صندوق پیامک: {smsCapabilities?.supportsHistoricalInboxRead ? 'فعال' : 'پشتیبانی نمی‌شود'}
              </span>
              <span>
                صف در انتظار: <span className="tabular-nums bm-text">{smsQueueStatus?.pendingCount ?? 0}</span>
              </span>
              <span>
                پیامک ناموفق: <span className="tabular-nums bm-text">{failedMessages.length}</span>
              </span>
              <span>
                نیازمند بررسی: <span className="tabular-nums bm-text">{reviewMessages.length}</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        <section className="rounded-xl border bm-surface p-6">
          <h2 className="text-sm font-semibold bm-text">سرشماره‌های بانکی ثبت‌شده</h2>
          {banks.length === 0 ? (
            <p className="mt-3 text-xs bm-text-subtle">
              هنوز بانکی با سرشماره پیامک اضافه نشده است.
            </p>
          ) : (
            <ul className="mt-3 divide-y bm-divider text-sm">
              {banks.map((bank) => (
                <li key={bank.id} className="flex items-center justify-between py-2.5">
                  <span className="font-medium bm-text">{bank.nameFa}</span>
                  <span className="font-mono text-xs bm-text-muted" dir="ltr">
                    {bank.smsSenders.length > 0 ? bank.smsSenders.join(', ') : '—'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border bm-surface p-6">
          <h2 className="text-sm font-semibold bm-text">پارسرهای بانک فعال</h2>
          {parserStrategies.length === 0 ? (
            <p className="mt-3 text-xs leading-6 bm-text-muted">
              هیچ فرمت پیامک بانکی جعلی یا حدسی بارگذاری نشده است. پارسرهای اختصاصی هر بانک پس از دریافت نمونه‌های واقعی ناشناس‌شده اضافه می‌شوند.
            </p>
          ) : (
            <ul className="mt-3 divide-y bm-divider text-xs">
              {parserStrategies.map((s) => (
                <li key={s.parserId} className="py-2 font-mono bm-text" dir="ltr">
                  {s.parserId} ({s.parserVersion})
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Android Policy Disclosure Note */}
      <section className="rounded-xl border bm-surface p-6 text-xs leading-6 bm-text-muted">
        <h2 className="text-sm font-semibold bm-text">سیاست مجوز و حریم خصوصی در نسخه اندروید</h2>
        <p className="mt-2">
          در نسخه بومی اندروید (کد Kotlin تحت <span className="font-mono" dir="ltr">apps/mobile/android/</span>)، پیش از درخواست مجوزهای{' '}
          <span className="font-mono">RECEIVE_SMS</span> و <span className="font-mono">READ_SMS</span> صفحه توضیح شفاف نمایش داده می‌شود. پردازش کاملاً محلی در پس‌زمینه (WorkManager) انجام می‌گیرد و پیامک‌ها هرگز به سرور ارسال نمی‌شوند.
          در نصب خارج از مارکت روی اندروید ۱۴ و ۱۵+ نیز راهنمای فعال‌سازی <span className="font-mono">Allow restricted settings</span> نمایش داده خواهد شد.
        </p>
      </section>
    </div>
  );
}
