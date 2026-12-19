import { useMemo, useState } from 'react';
import { CalendarRange, ChevronDown, X } from 'lucide-react';
import { formatDateOnlyForSettings } from '../../utils/format';

export type DateRangePreset =
  | 'ALL'
  | 'TODAY'
  | 'LAST_7_DAYS'
  | 'LAST_30_DAYS'
  | 'THIS_MONTH'
  | 'LAST_MONTH'
  | 'CUSTOM';

interface DateRangePickerProps {
  readonly fromDate: string;
  readonly toDate: string;
  readonly calendarSystem: 'PERSIAN' | 'GREGORIAN';
  readonly onChange: (next: { readonly fromDate: string; readonly toDate: string }) => void;
}

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${String(y)}-${m}-${d}`;
}

function computePresetRange(preset: Exclude<DateRangePreset, 'CUSTOM'>): {
  readonly fromDate: string;
  readonly toDate: string;
} {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  switch (preset) {
    case 'ALL':
      return { fromDate: '', toDate: '' };
    case 'TODAY': {
      const iso = toIsoDate(today);
      return { fromDate: iso, toDate: iso };
    }
    case 'LAST_7_DAYS': {
      const start = new Date(today);
      start.setDate(start.getDate() - 6);
      return { fromDate: toIsoDate(start), toDate: toIsoDate(today) };
    }
    case 'LAST_30_DAYS': {
      const start = new Date(today);
      start.setDate(start.getDate() - 29);
      return { fromDate: toIsoDate(start), toDate: toIsoDate(today) };
    }
    case 'THIS_MONTH': {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      return { fromDate: toIsoDate(start), toDate: toIsoDate(today) };
    }
    case 'LAST_MONTH': {
      const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const end = new Date(today.getFullYear(), today.getMonth(), 0);
      return { fromDate: toIsoDate(start), toDate: toIsoDate(end) };
    }
  }
}

const PRESET_OPTIONS: readonly {
  readonly key: Exclude<DateRangePreset, 'CUSTOM'>;
  readonly label: string;
}[] = [
  { key: 'ALL', label: 'همه زمان‌ها' },
  { key: 'TODAY', label: 'امروز' },
  { key: 'LAST_7_DAYS', label: '۷ روز گذشته' },
  { key: 'LAST_30_DAYS', label: '۳۰ روز گذشته' },
  { key: 'THIS_MONTH', label: 'این ماه' },
  { key: 'LAST_MONTH', label: 'ماه قبل' },
];

export function DateRangePicker({
  fromDate,
  toDate,
  calendarSystem,
  onChange,
}: DateRangePickerProps) {
  const [open, setOpen] = useState(false);

  const activePreset = useMemo<DateRangePreset>(() => {
    if (fromDate === '' && toDate === '') return 'ALL';
    for (const option of PRESET_OPTIONS) {
      if (option.key === 'ALL') continue;
      const range = computePresetRange(option.key);
      if (range.fromDate === fromDate && range.toDate === toDate) {
        return option.key;
      }
    }
    return 'CUSTOM';
  }, [fromDate, toDate]);

  const summaryLabel = useMemo(() => {
    if (activePreset !== 'CUSTOM') {
      return PRESET_OPTIONS.find((o) => o.key === activePreset)?.label ?? 'همه زمان‌ها';
    }
    if (fromDate && toDate) {
      return `${formatDateOnlyForSettings(`${fromDate}T12:00:00.000Z`, calendarSystem)} تا ${formatDateOnlyForSettings(`${toDate}T12:00:00.000Z`, calendarSystem)}`;
    }
    if (fromDate) {
      return `از ${formatDateOnlyForSettings(`${fromDate}T12:00:00.000Z`, calendarSystem)}`;
    }
    return `تا ${formatDateOnlyForSettings(`${toDate}T12:00:00.000Z`, calendarSystem)}`;
  }, [activePreset, calendarSystem, fromDate, toDate]);

  const isActive = fromDate !== '' || toDate !== '';
  const hasInvalidOrder = fromDate !== '' && toDate !== '' && fromDate > toDate;

  const applyPreset = (preset: Exclude<DateRangePreset, 'CUSTOM'>) => {
    onChange(computePresetRange(preset));
    setOpen(false);
  };

  return (
    <div className="relative">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-label="انتخاب بازه زمانی"
          className={`flex w-full items-center justify-between gap-2 rounded-lg border bm-input px-3 py-2 text-xs transition-colors ${
            isActive ? 'font-medium bm-text' : 'bm-text-muted'
          }`}
        >
          <span className="flex min-w-0 items-center gap-2">
            <CalendarRange className="h-3.5 w-3.5 shrink-0 bm-accent-text" />
            <span className="truncate">
              <span className="bm-text-subtle font-normal">بازه: </span>
              <span className="tabular-nums bm-text">{summaryLabel}</span>
            </span>
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 bm-text-subtle" />
        </button>

        {isActive && (
          <button
            type="button"
            onClick={() => onChange({ fromDate: '', toDate: '' })}
            title="پاک کردن بازه زمانی"
            aria-label="پاک کردن بازه زمانی"
            className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg border bm-btn-secondary"
          >
            <X className="h-3.5 w-3.5 bm-text-muted" />
          </button>
        )}
      </div>

      {open && (
        <>
          <div
            className="fixed inset-0 z-30 bg-black/25 sm:bg-transparent"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-label="فیلتر بازه زمانی"
            className="fixed inset-x-3 top-1/2 z-40 mx-auto max-w-sm -translate-y-1/2 space-y-4 rounded-xl border bm-surface p-4 shadow-xl sm:absolute sm:inset-x-auto sm:left-0 sm:top-full sm:mx-0 sm:mt-2 sm:w-80 sm:max-w-none sm:translate-y-0"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold bm-text">انتخاب بازه زمانی</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="بستن"
                className="rounded-md p-1 bm-text-subtle hover:bg-[var(--bm-surface-muted)] hover:text-[var(--bm-text)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Quick presets */}
            <div className="grid grid-cols-2 gap-1.5">
              {PRESET_OPTIONS.map((option) => {
                const selected = activePreset === option.key;
                return (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => applyPreset(option.key)}
                    className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      selected
                        ? 'bm-primary-btn border-transparent'
                        : 'bm-btn-secondary'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            {/* Custom range with explicit visible labels */}
            <div className="space-y-3 border-t bm-border pt-3">
              <p className="text-[11px] font-medium bm-text-muted">بازه دلخواه</p>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="bm-filter-from-date"
                    className="mb-1 block text-[11px] bm-text-subtle"
                  >
                    از تاریخ
                  </label>
                  <input
                    id="bm-filter-from-date"
                    type="date"
                    value={fromDate}
                    max={toDate || undefined}
                    onChange={(e) => onChange({ fromDate: e.target.value, toDate })}
                    className="w-full rounded-lg border bm-input px-2.5 py-1.5 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="bm-filter-to-date"
                    className="mb-1 block text-[11px] bm-text-subtle"
                  >
                    تا تاریخ
                  </label>
                  <input
                    id="bm-filter-to-date"
                    type="date"
                    value={toDate}
                    min={fromDate || undefined}
                    onChange={(e) => onChange({ fromDate, toDate: e.target.value })}
                    className="w-full rounded-lg border bm-input px-2.5 py-1.5 text-xs tabular-nums"
                  />
                </div>
              </div>
              {hasInvalidOrder && (
                <p className="text-[11px] bm-negative-text">
                  تاریخ شروع نباید بعد از تاریخ پایان باشد.
                </p>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t bm-border pt-3">
              <button
                type="button"
                disabled={!isActive}
                onClick={() => {
                  onChange({ fromDate: '', toDate: '' });
                  setOpen(false);
                }}
                className="text-xs font-medium bm-text-muted hover:text-[var(--bm-text)] disabled:opacity-40"
              >
                پاک کردن
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg bm-primary-btn px-3.5 py-1.5 text-xs font-medium whitespace-nowrap"
              >
                تأیید
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
