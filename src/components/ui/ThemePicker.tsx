import { Check } from 'lucide-react';
import {
  SHIRAZ_THEMES,
  type ShirazThemeId,
  type ThemeColorMode,
} from '../../config/shirazThemes';

interface ThemePickerProps {
  readonly value: ShirazThemeId;
  readonly onChange: (id: ShirazThemeId) => void;
  readonly colorMode?: ThemeColorMode;
  readonly compact?: boolean;
}

export function ThemePicker({
  value,
  onChange,
  colorMode = 'light',
  compact = false,
}: ThemePickerProps) {
  if (compact) {
    return (
      <div className="space-y-1">
        {SHIRAZ_THEMES.map((theme) => {
          const isSelected = theme.id === value;
          const previewTokens = colorMode === 'dark' ? theme.darkTokens : theme.tokens;
          return (
            <button
              key={theme.id}
              type="button"
              onClick={() => onChange(theme.id)}
              aria-pressed={isSelected}
              className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-right transition-colors ${
                isSelected
                  ? 'border-[var(--bm-primary)] bg-[var(--bm-surface-muted)]'
                  : 'border-transparent hover:bg-[var(--bm-surface-muted)]'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-xs font-medium text-[var(--bm-text)]">
                    {theme.nameFa}
                  </span>
                  {isSelected && (
                    <Check
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: previewTokens.primary }}
                    />
                  )}
                </div>
                <span className="block truncate text-[11px] text-[var(--bm-text-muted)]">
                  {theme.eraFa}
                </span>
              </div>
              <div className="relative flex h-4 w-[42px] shrink-0 overflow-hidden rounded-sm border border-black/15">
                {theme.shiny ? (
                  <>
                    <span
                      className="h-full w-full"
                      style={{
                        background:
                          colorMode === 'dark'
                            ? 'linear-gradient(120deg, #10164a 0%, #3d2187 40%, #6b359c 62%, #e8c152 92%, #fff0a8 100%)'
                            : 'linear-gradient(120deg, #1c39bb 0%, #4b2d8a 42%, #5b2c83 58%, #d4af37 86%, #f3d778 100%)',
                      }}
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          'linear-gradient(110deg, transparent 22%, rgba(255,255,255,0.4) 48%, transparent 72%)',
                      }}
                    />
                  </>
                ) : (
                  [previewTokens.bg, previewTokens.primary, previewTokens.accent].map((hex, i) => (
                    <span
                      key={`${theme.id}-${i}`}
                      className="h-4 w-3.5"
                      style={{ backgroundColor: hex }}
                    />
                  ))
                )}
              </div>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
      {SHIRAZ_THEMES.map((theme) => {
        const isSelected = theme.id === value;
        const t = colorMode === 'dark' ? theme.darkTokens : theme.tokens;
        const cardSwatches =
          colorMode === 'dark'
            ? [t.bg, t.surfaceMuted, t.primary, t.accent, t.positive]
            : theme.swatches;

        return (
          <button
            key={theme.id}
            type="button"
            onClick={() => onChange(theme.id)}
            aria-pressed={isSelected}
            className="group flex flex-col overflow-hidden rounded-xl border text-right transition-all hover:shadow-xs focus:outline-none focus-visible:ring-2"
            style={{
              backgroundColor: t.surface,
              borderColor: isSelected ? t.primary : t.border,
              boxShadow: isSelected ? `0 0 0 1px ${t.primary}` : undefined,
            }}
          >
            {/* 5-color architectural signature swatch strip */}
            <div
              className="relative flex h-10 w-full overflow-hidden border-b"
              style={{ borderColor: t.border }}
            >
              {theme.shiny ? (
                <div
                  className="h-full w-full"
                  style={{
                    background:
                      colorMode === 'dark'
                        ? 'linear-gradient(120deg, #10164a 0%, #3d2187 38%, #6b359c 60%, #e8c152 86%, #fff0a8 100%)'
                        : 'linear-gradient(120deg, #1c39bb 0%, #4b2d8a 38%, #5b2c83 56%, #d4af37 82%, #f3d778 100%)',
                  }}
                />
              ) : (
                cardSwatches.map((hex, index) => (
                  <div
                    key={`${theme.id}-${index}`}
                    className="h-full flex-1"
                    style={{ backgroundColor: hex }}
                  />
                ))
              )}
              {theme.shiny && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(110deg, transparent 22%, rgba(255,255,255,0.34) 45%, transparent 68%)',
                  }}
                />
              )}
            </div>

            <div className="flex flex-1 flex-col justify-between p-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold" style={{ color: t.text }}>
                      {theme.nameFa}
                    </h3>
                    <p className="mt-0.5 text-[11px]" style={{ color: t.textMuted }}>
                      {theme.eraFa}
                    </p>
                  </div>
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors"
                    style={{
                      borderColor: isSelected ? t.primary : t.borderStrong,
                      backgroundColor: isSelected ? t.primary : 'transparent',
                      color: t.primaryText,
                    }}
                  >
                    {isSelected && <Check className="h-3 w-3" />}
                  </span>
                </div>

                <p className="mt-2.5 text-xs leading-5" style={{ color: t.textMuted }}>
                  {theme.conceptFa}
                </p>
              </div>

              <div
                className="mt-3 flex items-center gap-3 border-t pt-2.5 text-[11px]"
                style={{ borderColor: t.border }}
              >
                <span className="flex items-center gap-1" style={{ color: t.textMuted }}>
                  <span className="h-2.5 w-2.5 rounded-xs" style={{ backgroundColor: t.primary }} />
                  اصلی
                </span>
                <span className="flex items-center gap-1" style={{ color: t.textMuted }}>
                  <span className="h-2.5 w-2.5 rounded-xs" style={{ backgroundColor: t.accent }} />
                  تاکید
                </span>
                <span className="flex items-center gap-1" style={{ color: t.textMuted }}>
                  <span className="h-2.5 w-2.5 rounded-xs" style={{ backgroundColor: t.positive }} />
                  ورودی
                </span>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
