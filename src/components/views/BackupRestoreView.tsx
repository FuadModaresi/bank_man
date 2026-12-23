import { useState, type FormEvent } from 'react';
import { Download, Upload } from 'lucide-react';
import {
  BMBACKUP_FILE_EXTENSION,
  BMBACKUP_FORMAT_VERSION,
  decryptAndValidateBmBackup,
  encryptBmBackupArchive,
  MINIMUM_ARGON2ID_PARAMS,
  restoreBmBackupSafely,
  serializeBmBackupArchive,
  type BackupRestoreMode,
  type BackupValidationReport,
} from '@bank-manager/backup';
import { useBankManager } from '../../context/BankManagerContext';
import { formatDateForSettings } from '../../utils/format';
import { HelpTip } from '../ui/HelpTip';

export function BackupRestoreView() {
  const { adapter, backupHistory, settings, refreshAll, notify } = useBankManager();

  // Export state
  const [exportPassword, setExportPassword] = useState('');
  const [exportConfirmPassword, setExportConfirmPassword] = useState('');
  const [includeRawSms, setIncludeRawSms] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  // Import state
  const [importFileText, setImportFileText] = useState<string | null>(null);
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [importPassword, setImportPassword] = useState('');
  const [restoreMode, setRestoreMode] = useState<BackupRestoreMode>('MERGE');
  const [validationReport, setValidationReport] = useState<BackupValidationReport | null>(null);
  const [importBusy, setImportBusy] = useState(false);

  const handleExport = async (e: FormEvent) => {
    e.preventDefault();
    setExportError(null);
    if (exportPassword.length < 8) {
      setExportError('رمز فایل پشتیبان باید حداقل ۸ کاراکتر باشد.');
      return;
    }
    if (exportPassword !== exportConfirmPassword) {
      setExportError('رمز عبور و تکرار آن یکسان نیستند.');
      return;
    }

    setExportBusy(true);
    try {
      const snapshot = await adapter.exportSnapshot({ includeRawSms });
      const archive = await encryptBmBackupArchive({
        password: exportPassword,
        payload: snapshot,
        includesRawSms: includeRawSms,
        kdfParams: MINIMUM_ARGON2ID_PARAMS,
      });
      const jsonText = serializeBmBackupArchive(archive);
      const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const dateTag = new Date().toISOString().slice(0, 10);
      const link = document.createElement('a');
      link.href = url;
      link.download = `bank-manager-${dateTag}${BMBACKUP_FILE_EXTENSION}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      await adapter.repositories.backupHistory.append({
        id: crypto.randomUUID(),
        formatVersion: BMBACKUP_FORMAT_VERSION,
        direction: 'EXPORT',
        status: 'CREATED',
        includesRawSms: includeRawSms,
        recordCounts: {
          banks: snapshot.banks.length,
          accounts: snapshot.accounts.length,
          transactions: snapshot.transactions.length,
          categories: snapshot.categories.length,
          audits: snapshot.transactionAudits.length,
          rawSms: snapshot.rawSmsMessages?.length ?? 0,
        },
        createdAt: new Date().toISOString(),
      });

      setExportPassword('');
      setExportConfirmPassword('');
      await refreshAll();
      notify('فایل پشتیبان رمزنگاری‌شده (.bmbackup) با موفقیت ایجاد و دانلود شد.');
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'ایجاد نسخه پشتیبان ناموفق بود.');
    } finally {
      setExportBusy(false);
    }
  };

  const handleFileSelected = async (file: File | null) => {
    setValidationReport(null);
    if (file === null) {
      setImportFileText(null);
      setImportFileName(null);
      return;
    }
    const text = await file.text();
    setImportFileText(text);
    setImportFileName(file.name);
  };

  const handleValidate = async () => {
    if (importFileText === null || importPassword.length === 0) return;
    setImportBusy(true);
    try {
      const result = await decryptAndValidateBmBackup(importFileText, importPassword);
      setValidationReport(result.report);
      if (result.report.valid) {
        notify('فایل پشتیبان رمزگشایی و اعتبارسنجی شد.');
      } else {
        notify('اعتبارسنجی فایل پشتیبان ناموفق بود.', 'error');
      }
    } finally {
      setImportBusy(false);
    }
  };

  const handleRestore = async () => {
    if (importFileText === null || importPassword.length === 0) return;
    setImportBusy(true);
    try {
      const res = await restoreBmBackupSafely({
        storage: adapter,
        archive: importFileText,
        password: importPassword,
        mode: restoreMode,
        historyId: crypto.randomUUID(),
        nowIso: new Date().toISOString(),
      });
      setValidationReport(res.report);
      if (res.restored) {
        await refreshAll();
        setImportPassword('');
        notify(
          restoreMode === 'REPLACE'
            ? 'اطلاعات محلی با موفقیت و به صورت اتمیک جایگزین شد.'
            : 'اطلاعات پشتیبان با موفقیت ادغام شد.',
        );
      } else {
        notify('بازیابی متوقف شد و دیتابیس فعلی بدون تغییر باقی ماند.', 'error');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'خطا در بازیابی فایل پشتیبان.', 'error');
    } finally {
      setImportBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight bm-text">پشتیبان‌گیری و بازیابی</h1>
          <HelpTip sectionKey="backup" variant="section" />
        </div>
        <p className="mt-1 text-sm bm-text-muted">
          فایل‌های <span className="font-mono">{BMBACKUP_FILE_EXTENSION}</span> با مشتق‌سازی کلید{' '}
          <span className="font-mono">Argon2id</span> و رمزنگاری احرازشده <span className="font-mono">AES-256-GCM</span> ساخته می‌شوند. کلید دیتابیس دستگاه هرگز صادر نمی‌شود.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Export Card */}
        <section className="rounded-xl border bm-surface p-6">
          <div className="flex items-center gap-2 bm-text">
            <Download className="h-4 w-4 bm-accent-text" />
            <h2 className="text-sm font-semibold">ایجاد نسخه پشتیبان رمزنگاری‌شده</h2>
          </div>
          <p className="mt-1 text-xs leading-6 bm-text-muted">
            شامل بانک‌ها، حساب‌ها، تراکنش‌ها، دسته‌بندی‌ها، تاریخچه ممیزی و تنظیمات محلی.
          </p>

          <form onSubmit={(e) => void handleExport(e)} className="mt-4 space-y-4">
            <div>
              <div className="mb-1 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text-muted">
                  رمز فایل پشتیبان (حداقل ۸ کاراکتر)
                </label>
                <HelpTip fieldKey="backup.exportPassword" />
              </div>
              <input
                type="password"
                required
                value={exportPassword}
                onChange={(e) => setExportPassword(e.target.value)}
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
                dir="ltr"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium bm-text-muted">تکرار رمز فایل پشتیبان</label>
              <input
                type="password"
                required
                value={exportConfirmPassword}
                onChange={(e) => setExportConfirmPassword(e.target.value)}
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
                dir="ltr"
              />
            </div>

            <div className="flex items-center gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs bm-text-muted">
                <input
                  type="checkbox"
                  checked={includeRawSms}
                  onChange={(e) => setIncludeRawSms(e.target.checked)}
                  className="h-4 w-4 rounded border-[var(--bm-border-strong)] accent-[var(--bm-primary)]"
                />
                <span>شامل شدن پیامک‌های خام (به صورت پیش‌فرض غیرفعال است)</span>
              </label>
              <HelpTip fieldKey="backup.includeRawSms" />
            </div>

            {exportError && (
              <p className="rounded-lg border bm-negative-soft px-3 py-2 text-xs">
                {exportError}
              </p>
            )}

            <button
              type="submit"
              disabled={exportBusy}
              className="w-full rounded-lg bm-primary-btn px-4 py-2.5 text-sm font-medium disabled:opacity-60"
            >
              {exportBusy ? 'در حال رمزنگاری (Argon2id)...' : 'دانلود فایل .bmbackup'}
            </button>
          </form>
        </section>

        {/* Restore Card */}
        <section className="rounded-xl border bm-surface p-6">
          <div className="flex items-center gap-2 bm-text">
            <Upload className="h-4 w-4 bm-accent-text" />
            <h2 className="text-sm font-semibold">اعتبارسنجی و بازیابی پشتیبان</h2>
          </div>
          <p className="mt-1 text-xs leading-6 bm-text-muted">
            تمام فایل پیش از تغییر دیتابیس فعلی رمزگشایی و اعتبارسنجی می‌شود.
          </p>

          <div className="mt-4 space-y-4">
            <div>
              <div className="mb-1 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text-muted">انتخاب فایل .bmbackup</label>
                <HelpTip fieldKey="backup.importFile" />
              </div>
              <input
                type="file"
                accept=".bmbackup,.json"
                onChange={(e) => void handleFileSelected(e.target.files?.[0] ?? null)}
                className="w-full rounded-lg border bm-input px-3 py-2 text-xs bm-text-muted file:ml-3 file:rounded-md file:border-0 file:bg-[var(--bm-surface-muted)] file:px-3 file:py-1 file:text-xs file:font-medium file:text-[var(--bm-text)]"
              />
              {importFileName && (
                <p className="mt-1 font-mono text-xs bm-text-subtle" dir="ltr">
                  {importFileName}
                </p>
              )}
            </div>

            <div>
              <div className="mb-1 flex items-center gap-1.5">
                <label className="text-xs font-medium bm-text-muted">رمز فایل پشتیبان</label>
                <HelpTip fieldKey="backup.importPassword" />
              </div>
              <input
                type="password"
                value={importPassword}
                onChange={(e) => setImportPassword(e.target.value)}
                className="w-full rounded-lg border bm-input px-3 py-2 text-sm"
                dir="ltr"
              />
            </div>

            <div className="flex items-center gap-2">
              <div className="flex flex-1 gap-1 rounded-lg bm-seg-track p-1">
                <button
                  type="button"
                  onClick={() => setRestoreMode('MERGE')}
                  className={`flex-1 rounded-md py-1.5 text-xs font-medium ${
                    restoreMode === 'MERGE' ? 'bm-seg-active' : 'bm-seg-idle'
                  }`}
                >
                  ادغام (Merge)
                </button>
                <button
                  type="button"
                  onClick={() => setRestoreMode('REPLACE')}
                  className={`flex-1 rounded-md py-1.5 text-xs font-medium ${
                    restoreMode === 'REPLACE' ? 'bm-seg-active' : 'bm-seg-idle'
                  }`}
                >
                  جایگزینی کامل (Replace)
                </button>
              </div>
              <HelpTip fieldKey="backup.restoreMode" />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={importBusy || importFileText === null || importPassword.length === 0}
                onClick={() => void handleValidate()}
                className="flex-1 rounded-lg border bm-btn-secondary px-4 py-2 text-sm font-medium disabled:opacity-50"
              >
                بررسی فایل
              </button>
              <button
                type="button"
                disabled={importBusy || importFileText === null || importPassword.length === 0}
                onClick={() => void handleRestore()}
                className="flex-1 rounded-lg bm-primary-btn px-4 py-2 text-sm font-medium disabled:opacity-50"
              >
                {importBusy ? 'در حال اجرا...' : 'اجرای بازیابی'}
              </button>
            </div>

            {validationReport !== null && (
              <div
                className={`rounded-lg border p-3 text-xs leading-6 ${
                  validationReport.valid ? 'bm-positive-soft' : 'bm-negative-soft'
                }`}
              >
                <p className="font-semibold">
                  {validationReport.valid ? 'فایل معتبر است' : 'اعتبارسنجی ناموفق بود'}
                </p>
                {validationReport.counts && (
                  <p className="mt-1 tabular-nums">
                    بانک: {validationReport.counts.banks} · حساب: {validationReport.counts.accounts} · تراکنش:{' '}
                    {validationReport.counts.transactions} · دسته‌بندی: {validationReport.counts.categories} · پیامک خام:{' '}
                    {validationReport.counts.rawSmsMessages}
                  </p>
                )}
                {validationReport.errors.length > 0 && (
                  <ul className="mt-1 list-disc pr-4">
                    {validationReport.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Backup History */}
      <section className="rounded-xl border bm-surface">
        <div className="border-b bm-border px-6 py-4">
          <h2 className="text-sm font-semibold bm-text">تاریخچه پشتیبان‌گیری</h2>
        </div>
        {backupHistory.length === 0 ? (
          <p className="px-6 py-8 text-center text-sm bm-text-subtle">
            هنوز عملیات پشتیبان‌گیری یا بازیابی ثبت نشده است.
          </p>
        ) : (
          <div className="divide-y bm-divider">
            {backupHistory.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 text-xs">
                <div>
                  <span className="font-medium bm-text">
                    {item.direction === 'EXPORT'
                      ? 'خروجی پشتیبان'
                      : item.direction === 'IMPORT_REPLACE'
                        ? 'بازیابی (جایگزینی)'
                        : 'بازیابی (ادغام)'}
                  </span>
                  <span className="mr-2 bm-text-muted">
                    نسخه {item.formatVersion} · {item.recordCounts.transactions} تراکنش ·{' '}
                    {item.includesRawSms ? 'شامل پیامک خام' : 'بدون پیامک خام'}
                  </span>
                </div>
                <span className="tabular-nums bm-text-muted">
                  {formatDateForSettings(item.createdAt, settings.calendarSystem)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
