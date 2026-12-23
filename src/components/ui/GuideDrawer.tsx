import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Eye,
  EyeOff,
  HelpCircle,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  ALL_GUIDE_SECTIONS_ORDER,
  FIELD_HELP,
  GETTING_STARTED_STEPS,
  HELP_FAQ_ITEMS,
  SECTION_GUIDES,
  type GuideSectionKey,
} from '../../config/helpGuides';
import { useHelpGuide } from '../../context/HelpGuideContext';

type DrawerTab = 'current' | 'start' | 'all' | 'faq';

interface GuideDrawerProps {
  readonly onNavigate: (tab: GuideSectionKey) => void;
}

export function GuideDrawer({ onNavigate }: GuideDrawerProps) {
  const {
    drawerOpen,
    closeGuide,
    drawerSection,
    setDrawerSection,
    hintsEnabled,
    toggleHints,
  } = useHelpGuide();

  const [tab, setTab] = useState<DrawerTab>('current');
  const [searchQuery, setSearchQuery] = useState('');
  const [openFaqId, setOpenFaqId] = useState<string | null>(HELP_FAQ_ITEMS[0]?.id ?? null);

  useEffect(() => {
    if (drawerOpen) setTab('current');
  }, [drawerOpen, drawerSection]);

  useEffect(() => {
    if (!drawerOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeGuide();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [closeGuide, drawerOpen]);

  const activeGuide = SECTION_GUIDES[drawerSection];

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredSections = useMemo(() => {
    if (normalizedQuery.length === 0) {
      return ALL_GUIDE_SECTIONS_ORDER.map((key) => SECTION_GUIDES[key]);
    }
    return ALL_GUIDE_SECTIONS_ORDER.map((key) => SECTION_GUIDES[key]).filter((sec) => {
      if (
        sec.title.toLowerCase().includes(normalizedQuery) ||
        sec.shortSummary.toLowerCase().includes(normalizedQuery) ||
        sec.purpose.toLowerCase().includes(normalizedQuery) ||
        sec.steps.some((s) => s.toLowerCase().includes(normalizedQuery))
      ) {
        return true;
      }
      return sec.fieldKeys.some((fk) => {
        const f = FIELD_HELP[fk];
        return (
          f !== undefined &&
          (f.label.toLowerCase().includes(normalizedQuery) ||
            f.description.toLowerCase().includes(normalizedQuery))
        );
      });
    });
  }, [normalizedQuery]);

  if (!drawerOpen) return null;

  const jumpToSection = (section: GuideSectionKey) => {
    onNavigate(section);
    setDrawerSection(section);
    closeGuide();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex justify-end bg-black/55 backdrop-blur-[1px]"
      onClick={closeGuide}
      dir="rtl"
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="راهنمای جامع کار با برنامه"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-lg flex-col border-r bm-surface shadow-2xl"
      >
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-3 border-b bm-border px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 bm-accent-text shrink-0" aria-hidden="true" />
              <h2 className="text-base font-semibold bm-text">راهنمای کار با برنامه</h2>
            </div>
            <p className="mt-0.5 text-xs bm-text-muted">
              راهنمای قدم‌به‌قدم تمام بخش‌ها، فیلدها و نکات حریم خصوصی (۱۰۰٪ محلی)
            </p>
          </div>
          <button
            type="button"
            onClick={closeGuide}
            aria-label="بستن پنل راهنما"
            className="rounded-md p-1.5 bm-text-muted hover:bg-[var(--bm-surface-muted)] hover:text-[var(--bm-text)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Inline Hints Toggle */}
        <div className="flex items-center justify-between gap-3 border-b bm-border bm-surface-muted px-5 py-2.5 text-xs">
          <span className="flex items-center gap-2 bm-text-muted">
            {hintsEnabled ? (
              <Eye className="h-3.5 w-3.5 bm-accent-text shrink-0" />
            ) : (
              <EyeOff className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>
              نشانه‌های راهنمای بازشو کنار بخش‌ها و فیلدها:{' '}
              <strong className="bm-text">{hintsEnabled ? 'روشن' : 'خاموش'}</strong>
            </span>
          </span>
          <button
            type="button"
            onClick={toggleHints}
            className="rounded-md border bm-btn-secondary px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0"
          >
            {hintsEnabled ? 'مخفی کردن' : 'نمایش'}
          </button>
        </div>

        {/* Tabs */}
        <div className="border-b bm-border px-5 py-2.5">
          <div className="flex items-center gap-1 overflow-x-auto rounded-lg bm-seg-track p-1">
            {(
              [
                { key: 'current', label: 'بخش فعلی' },
                { key: 'start', label: 'شروع سریع' },
                { key: 'all', label: 'همه بخش‌ها' },
                { key: 'faq', label: 'سوالات متداول' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`flex-1 rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  tab === item.key ? 'bm-seg-active' : 'bm-seg-idle'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {tab === 'current' && (
            <div className="space-y-6">
              <div className="space-y-1.5">
                <p className="text-[11px] bm-text-subtle">بخش انتخاب‌شده</p>
                <h3 className="text-base font-semibold bm-text">{activeGuide.title}</h3>
                <p className="text-xs leading-6 bm-text-muted">{activeGuide.purpose}</p>
              </div>

              <div className="space-y-2.5 border-t bm-border pt-4">
                <h4 className="text-xs font-semibold bm-text">مراحل کار</h4>
                <ol className="space-y-2.5">
                  {activeGuide.steps.map((stepText, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-xs leading-6 bm-text-muted">
                      <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bm-surface-muted text-[11px] font-semibold tabular-nums bm-text">
                        {(idx + 1).toLocaleString('fa-IR')}
                      </span>
                      <span>{stepText}</span>
                    </li>
                  ))}
                </ol>
              </div>

              {activeGuide.fieldKeys.length > 0 && (
                <div className="space-y-2.5 border-t bm-border pt-4">
                  <h4 className="text-xs font-semibold bm-text">راهنمای فیلدهای این بخش</h4>
                  <dl className="divide-y bm-divider border-t border-b bm-border">
                    {activeGuide.fieldKeys.map((fk) => {
                      const field = FIELD_HELP[fk];
                      if (field === undefined) return null;
                      return (
                        <div key={fk} className="py-3 space-y-1">
                          <dt className="text-xs font-semibold bm-text">{field.label}</dt>
                          <dd className="text-xs leading-5 bm-text-muted">{field.description}</dd>
                          {field.example && (
                            <dd className="text-[11px] bm-text-subtle">
                              مثال: <span className="bm-text">{field.example}</span>
                            </dd>
                          )}
                          {field.tip && (
                            <dd className="text-[11px] bm-accent-text">نکته: {field.tip}</dd>
                          )}
                        </div>
                      );
                    })}
                  </dl>
                </div>
              )}

              {activeGuide.tips.length > 0 && (
                <div className="space-y-2 border-t bm-border pt-4">
                  <h4 className="text-xs font-semibold bm-text">نکات کاربردی</h4>
                  <ul className="list-disc space-y-1.5 pr-4 text-xs leading-5 bm-text-muted">
                    {activeGuide.tips.map((t, idx) => (
                      <li key={idx}>{t}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex items-start gap-2 rounded-lg border bm-border bm-surface-muted p-3.5 text-xs leading-5 bm-text-muted">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 bm-positive-text" />
                <span>{activeGuide.privacyNote}</span>
              </div>
            </div>
          )}

          {tab === 'start' && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold bm-text">راه‌اندازی قدم‌به‌قدم برای کاربران جدید</h3>
                <p className="text-xs leading-5 bm-text-muted">
                  این پنج قدم را به ترتیب انجام دهید تا محیط مالی محلی شما کامل و دقیق آماده شود.
                </p>
              </div>
              <div className="divide-y bm-divider border-t border-b bm-border">
                {GETTING_STARTED_STEPS.map((item) => (
                  <div key={item.step} className="py-4 space-y-2">
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bm-primary-btn text-xs font-semibold tabular-nums">
                        {item.step.toLocaleString('fa-IR')}
                      </span>
                      <div className="min-w-0 space-y-1">
                        <h4 className="text-sm font-semibold bm-text">{item.title}</h4>
                        <p className="text-xs leading-5 bm-text-muted">{item.description}</p>
                        <button
                          type="button"
                          onClick={() => jumpToSection(item.section)}
                          className="mt-1 inline-flex items-center gap-1 text-xs font-medium bm-accent-text hover:underline"
                        >
                          <span>{item.actionLabel}</span>
                          <ArrowLeft className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'all' && (
            <div className="space-y-4">
              <div className="relative">
                <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 bm-text-subtle" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="جستجو در نام بخش‌ها، فیلدها یا راهنما..."
                  className="w-full rounded-lg border bm-input py-2 pr-9 pl-3 text-xs"
                />
              </div>

              {filteredSections.length === 0 ? (
                <p className="py-8 text-center text-xs bm-text-subtle">
                  موردی مطابق عبارت «{searchQuery.trim()}» پیدا نشد.
                </p>
              ) : (
                <div className="divide-y bm-divider border-t border-b bm-border">
                  {filteredSections.map((sec) => (
                    <div key={sec.key} className="py-3.5 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-sm font-semibold bm-text">{sec.title}</h4>
                        <button
                          type="button"
                          onClick={() => {
                            setDrawerSection(sec.key);
                            setTab('current');
                          }}
                          className="text-xs font-medium bm-accent-text hover:underline whitespace-nowrap shrink-0"
                        >
                          مشاهده راهنما
                        </button>
                      </div>
                      <p className="text-xs leading-5 bm-text-muted">{sec.shortSummary}</p>
                      <button
                        type="button"
                        onClick={() => jumpToSection(sec.key)}
                        className="inline-flex items-center gap-1 text-[11px] bm-text-subtle hover:text-[var(--bm-text)]"
                      >
                        <span>رفتن به صفحه {sec.title}</span>
                        <ArrowLeft className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'faq' && (
            <div className="divide-y bm-divider border-t border-b bm-border">
              {HELP_FAQ_ITEMS.map((item) => {
                const isOpen = openFaqId === item.id;
                return (
                  <div key={item.id} className="py-3">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                      className="flex w-full items-start justify-between gap-2 text-right text-xs font-semibold bm-text"
                    >
                      <span className="leading-5">{item.question}</span>
                      <HelpCircle
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          isOpen ? 'bm-accent-text' : 'bm-text-subtle'
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="mt-2 text-xs leading-6 bm-text-muted">{item.answer}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t bm-border px-5 py-3 text-[11px] bm-text-subtle">
          <span>برای باز کردن راهنمای هر فیلد، روی نماد ؟ کنار آن بزنید.</span>
          <button
            type="button"
            onClick={closeGuide}
            className="rounded-md border bm-btn-secondary px-3 py-1.5 text-xs font-medium shrink-0"
          >
            بستن
          </button>
        </div>
      </aside>
    </div>
  );
}
