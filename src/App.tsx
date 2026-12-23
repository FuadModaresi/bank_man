import { useEffect, useState } from 'react';
import {
  Building2,
  FolderKanban,
  HardDriveDownload,
  HelpCircle,
  KeyRound,
  LayoutDashboard,
  ListOrdered,
  Menu,
  Moon,
  Palette,
  Plus,
  Repeat,
  Settings,
  Smartphone,
  Sun,
  X,
} from 'lucide-react';
import { getShirazTheme, getThemeTokens } from './config/shirazThemes';
import { BankManagerProvider, useBankManager } from './context/BankManagerContext';
import { HelpGuideProvider, useHelpGuide } from './context/HelpGuideContext';
import { AppLogo } from './components/ui/AppLogo';
import { ExternalServicesNav } from './components/ui/ExternalServicesNav';
import { GuideDrawer } from './components/ui/GuideDrawer';
import { OfflineIndicator } from './components/ui/OfflineIndicator';
import { PWAInstallButton } from './components/ui/PWAInstallButton';
import { ThemePicker } from './components/ui/ThemePicker';
import { DashboardView } from './components/views/DashboardView';
import { TransactionsView } from './components/views/TransactionsView';
import { RecurringTransactionsView } from './components/views/RecurringTransactionsView';
import { BanksAccountsView } from './components/views/BanksAccountsView';
import { CategoriesView } from './components/views/CategoriesView';
import { SmsManagementView } from './components/views/SmsManagementView';
import { BackupRestoreView } from './components/views/BackupRestoreView';
import { AuthLicenseView } from './components/views/AuthLicenseView';
import { SettingsView } from './components/views/SettingsView';

type NavTab =
  | 'dashboard'
  | 'transactions'
  | 'recurring'
  | 'banks'
  | 'categories'
  | 'sms'
  | 'backup'
  | 'license'
  | 'settings';

const NAV_ITEMS: readonly {
  readonly key: NavTab;
  readonly label: string;
  readonly icon: typeof LayoutDashboard;
}[] = [
  { key: 'dashboard', label: 'داشبورد', icon: LayoutDashboard },
  { key: 'transactions', label: 'تراکنش‌ها', icon: ListOrdered },
  { key: 'recurring', label: 'تراکنش‌های دوره‌ای', icon: Repeat },
  { key: 'banks', label: 'بانک‌ها و حساب‌ها', icon: Building2 },
  { key: 'categories', label: 'دسته‌بندی‌ها', icon: FolderKanban },
  { key: 'sms', label: 'مدیریت پیامک', icon: Smartphone },
  { key: 'backup', label: 'پشتیبان‌گیری', icon: HardDriveDownload },
  { key: 'license', label: 'حساب و لایسنس', icon: KeyRound },
  { key: 'settings', label: 'تنظیمات', icon: Settings },
];

const MORE_TABS: readonly NavTab[] = ['recurring', 'categories', 'sms', 'backup', 'license', 'settings'];

function BankManagerShell() {
  const {
    isLoading,
    initError,
    toast,
    clearToast,
    themeId,
    setThemeId,
    colorMode,
    toggleColorMode,
    recurringSummary,
  } = useBankManager();
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [newTxModalOpen, setNewTxModalOpen] = useState(false);

  const activeTheme = getShirazTheme(themeId);
  const activeTokens = getThemeTokens(themeId, colorMode);

  const navigate = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    setThemeMenuOpen(false);
  };

  const openNewTransaction = () => {
    setActiveTab('transactions');
    setNewTxModalOpen(true);
    setMobileMenuOpen(false);
    setThemeMenuOpen(false);
  };

  // Support PWA manifest shortcuts (/?action=new-transaction, /?tab=sms, /?tab=backup)
  // and remove the one-shot query parameters afterwards.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    const tab = params.get('tab');
    if (action !== 'new-transaction' && tab !== 'sms' && tab !== 'backup') return;

    if (action === 'new-transaction') {
      setActiveTab('transactions');
      setNewTxModalOpen(true);
    } else if (tab === 'sms' || tab === 'backup') {
      setActiveTab(tab);
    }

    params.delete('action');
    params.delete('tab');
    const query = params.toString();
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${query.length > 0 ? `?${query}` : ''}${window.location.hash}`,
    );
  }, []);

  const activeLabel = NAV_ITEMS.find((i) => i.key === activeTab)?.label ?? 'داشبورد';
  const isMoreActive = MORE_TABS.includes(activeTab);

  if (isLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bm-canvas p-6" dir="rtl">
        <AppLogo size={64} />
        <p className="text-sm bm-text-muted">در حال باز کردن دیتابیس رمزنگاری‌شده محلی...</p>
      </div>
    );
  }

  if (initError !== null) {
    return (
      <div className="flex min-h-screen items-center justify-center bm-canvas p-6" dir="rtl">
        <div className="max-w-md rounded-xl border bm-negative-soft p-6">
          <h1 className="text-base font-semibold">خطا در دسترسی به دیتابیس محلی</h1>
          <p className="mt-2 text-sm bm-text-muted">{initError}</p>
        </div>
      </div>
    );
  }

  return (
    <HelpGuideProvider activeTab={activeTab}>
    <div className="flex min-h-screen bm-canvas" dir="rtl">
      {/* Desktop Right Sidebar */}
      <aside className="hidden w-64 shrink-0 border-l bm-surface lg:flex lg:flex-col">
        <div className="flex h-16 items-center gap-2.5 border-b bm-border px-5">
          <AppLogo size={36} />
          <span className="text-base font-semibold tracking-tight bm-text whitespace-nowrap shrink-0">
            Bank Manager
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-4" aria-label="منوی اصلی">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => navigate(item.key)}
                className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive ? 'bm-nav-active' : 'bm-nav-idle'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="flex-1 text-right">{item.label}</span>
                {item.key === 'recurring' && recurringSummary.reminderCount > 0 && (
                  <span className="inline-flex min-w-5 items-center justify-center rounded-md border bm-warning-banner px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">
                    {recurringSummary.reminderCount.toLocaleString('fa-IR')}
                  </span>
                )}
              </button>
            );
          })}
          <ExternalServicesNav />
        </nav>

        <div className="space-y-3 border-t bm-border px-5 py-4 text-xs leading-5 bm-text-muted">
          <PWAInstallButton variant="sidebar" />
          <div>
            <p>
              تم: {activeTheme.nameFa} · {colorMode === 'dark' ? 'تاریک' : 'روشن'}
            </p>
            <p className="mt-0.5 opacity-80">ذخیره‌سازی کاملاً محلی روی دستگاه</p>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Overlay (More Menu) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-black/55 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="flex h-full w-72 max-w-[85vw] flex-col bm-surface shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-16 items-center justify-between border-b bm-border px-5">
              <div className="flex items-center gap-2.5">
                <AppLogo size={32} />
                <span className="text-base font-semibold bm-text">Bank Manager</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="بستن منو"
                className="rounded-md p-1.5 bm-text-muted hover:bg-[var(--bm-surface-muted)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto p-4">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => navigate(item.key)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium whitespace-nowrap ${
                      isActive ? 'bm-nav-active' : 'bm-nav-idle'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="flex-1 text-right">{item.label}</span>
                    {item.key === 'recurring' && recurringSummary.reminderCount > 0 && (
                      <span className="inline-flex min-w-5 items-center justify-center rounded-md border bm-warning-banner px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">
                        {recurringSummary.reminderCount.toLocaleString('fa-IR')}
                      </span>
                    )}
                  </button>
                );
              })}
              <ExternalServicesNav onNavigate={() => setMobileMenuOpen(false)} />
            </nav>
            <div className="space-y-2.5 border-t bm-border p-4 pb-safe">
              <button
                type="button"
                onClick={toggleColorMode}
                className="flex w-full items-center justify-between rounded-lg border bm-btn-secondary px-3.5 py-2.5 text-xs font-medium"
              >
                <span>{colorMode === 'dark' ? 'حالت روشن (روز)' : 'حالت تاریک (شب)'}</span>
                {colorMode === 'dark' ? (
                  <Sun className="h-4 w-4 bm-accent-text" />
                ) : (
                  <Moon className="h-4 w-4 bm-accent-text" />
                )}
              </button>
              <div className="empty:hidden">
                <PWAInstallButton variant="sidebar" />
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b bm-surface px-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="lg:hidden">
              <AppLogo size={30} />
            </div>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="bm-text-muted hidden sm:inline">مدیریت مالی</span>
              <span className="opacity-40 hidden sm:inline">/</span>
              <span className="font-semibold bm-text truncate">{activeLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Contextual User Guide Drawer Trigger */}
            <GuideLauncherButton />

            {/* One-tap Light / Dark Mode Toggle */}
            <button
              type="button"
              onClick={toggleColorMode}
              aria-label={colorMode === 'dark' ? 'تغییر به حالت روشن' : 'تغییر به حالت تاریک'}
              title={colorMode === 'dark' ? 'حالت روشن' : 'حالت تاریک'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border bm-btn-secondary shrink-0"
            >
              {colorMode === 'dark' ? (
                <Sun className="h-4 w-4 bm-accent-text" />
              ) : (
                <Moon className="h-4 w-4 bm-accent-text" />
              )}
            </button>

            {/* Shiraz Gardens Palette Selector */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setThemeMenuOpen((prev) => !prev)}
                aria-expanded={themeMenuOpen}
                aria-label="تغییر پالت رنگ باغ‌های شیراز"
                className="inline-flex h-9 items-center gap-2 rounded-lg border bm-btn-secondary px-2.5 text-xs font-medium whitespace-nowrap sm:px-3"
              >
                <Palette className="h-3.5 w-3.5 bm-accent-text shrink-0" />
                <span className="hidden sm:inline">{activeTheme.nameFa}</span>
                <span className="flex overflow-hidden rounded-xs border border-black/15">
                  <span className="h-3 w-2" style={{ backgroundColor: activeTokens.primary }} />
                  <span className="h-3 w-2" style={{ backgroundColor: activeTokens.accent }} />
                </span>
              </button>

              {themeMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setThemeMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="fixed inset-x-3 top-[4.5rem] z-40 mx-auto max-h-[min(24rem,calc(100vh-5.5rem))] max-w-sm overflow-y-auto rounded-xl border bm-surface p-2.5 shadow-lg sm:absolute sm:inset-x-auto sm:left-0 sm:top-full sm:mx-0 sm:mt-2 sm:max-h-80 sm:w-72 sm:max-w-none">
                    <div className="mb-2 flex items-center justify-between gap-2 px-2 py-1">
                      <span className="text-xs font-semibold bm-text">
                        تم باغ‌های شیراز
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={toggleColorMode}
                          className="inline-flex items-center gap-1 rounded-md border bm-border px-2 py-0.5 text-[11px] bm-text-muted hover:bg-[var(--bm-surface-muted)]"
                        >
                          {colorMode === 'dark' ? (
                            <>
                              <Sun className="h-3 w-3 bm-accent-text" />
                              <span>روز</span>
                            </>
                          ) : (
                            <>
                              <Moon className="h-3 w-3 bm-accent-text" />
                              <span>شب</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate('settings')}
                          className="text-[11px] font-medium bm-accent-text hover:underline"
                        >
                          نمای کامل
                        </button>
                      </div>
                    </div>
                    <ThemePicker
                      compact
                      colorMode={colorMode}
                      value={themeId}
                      onChange={(id) => {
                        setThemeId(id);
                        setThemeMenuOpen(false);
                      }}
                    />
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={openNewTransaction}
              className="hidden items-center gap-1.5 rounded-lg bm-primary-btn px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 lg:inline-flex"
            >
              <Plus className="h-4 w-4" />
              <span>تراکنش جدید</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 sm:px-8 sm:py-8 lg:pb-8">
          {activeTab === 'dashboard' && (
            <DashboardView
              onOpenNewTransaction={openNewTransaction}
              onNavigate={(t) => navigate(t)}
            />
          )}
          {activeTab === 'transactions' && (
            <TransactionsView
              newTxOpen={newTxModalOpen}
              setNewTxOpen={setNewTxModalOpen}
              onNavigateBanks={() => navigate('banks')}
            />
          )}
          {activeTab === 'recurring' && (
            <RecurringTransactionsView onNavigateBanks={() => navigate('banks')} />
          )}
          {activeTab === 'banks' && <BanksAccountsView />}
          {activeTab === 'categories' && <CategoriesView />}
          {activeTab === 'sms' && <SmsManagementView />}
          {activeTab === 'backup' && <BackupRestoreView />}
          {activeTab === 'license' && <AuthLicenseView />}
          {activeTab === 'settings' && (
            <SettingsView onNavigateLicense={() => navigate('license')} />
          )}
        </main>
      </div>

      {/* Fixed Mobile Bottom Tab Bar */}
      <nav
        aria-label="ناوبری سریع موبایل"
        className="fixed inset-x-0 bottom-0 z-30 border-t bm-surface pb-safe shadow-[0_-4px_16px_rgba(0,0,0,0.08)] lg:hidden"
      >
        <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center px-1">
          <MobileTabButton
            active={activeTab === 'dashboard'}
            icon={LayoutDashboard}
            label="داشبورد"
            onClick={() => navigate('dashboard')}
          />
          <MobileTabButton
            active={activeTab === 'transactions'}
            icon={ListOrdered}
            label="تراکنش‌ها"
            onClick={() => navigate('transactions')}
          />
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={openNewTransaction}
              aria-label="ثبت تراکنش جدید"
              className="flex h-11 w-11 items-center justify-center rounded-xl bm-primary-btn shadow-md transition-transform active:scale-95"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
          <MobileTabButton
            active={activeTab === 'banks'}
            icon={Building2}
            label="حساب‌ها"
            onClick={() => navigate('banks')}
          />
          <MobileTabButton
            active={isMoreActive || mobileMenuOpen}
            icon={Menu}
            label="بیشتر"
            badgeCount={recurringSummary.reminderCount}
            onClick={() => setMobileMenuOpen(true)}
          />
        </div>
      </nav>

      {/* Transient Toast Feedback */}
      {toast !== null && (
        <div
          role="status"
          className={`fixed bottom-20 left-4 right-4 z-50 flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm shadow-md sm:right-auto sm:left-5 lg:bottom-5 ${
            toast.tone === 'error' ? 'bm-negative-soft' : 'bm-surface'
          }`}
        >
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={clearToast}
            aria-label="بستن پیام"
            className="bm-text-muted hover:text-[var(--bm-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      <OfflineIndicator />
      <GuideDrawer onNavigate={(t) => navigate(t)} />
    </div>
    </HelpGuideProvider>
  );
}

function MobileTabButton({
  active,
  icon: Icon,
  label,
  badgeCount = 0,
  onClick,
}: {
  readonly active: boolean;
  readonly icon: typeof LayoutDashboard;
  readonly label: string;
  readonly badgeCount?: number;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[11px] font-medium transition-colors ${
        active ? 'text-[var(--bm-primary)]' : 'bm-text-muted hover:text-[var(--bm-text)]'
      }`}
    >
      <span
        className={`relative flex h-7 w-10 items-center justify-center rounded-lg transition-colors ${
          active ? 'bg-[var(--bm-surface-muted)]' : ''
        }`}
      >
        <Icon className="h-[18px] w-[18px]" />
        {badgeCount > 0 && (
          <span className="absolute -top-0.5 -left-0.5 flex h-4 min-w-4 items-center justify-center rounded-md border bm-warning-banner px-1 text-[9px] font-bold tabular-nums">
            {badgeCount.toLocaleString('fa-IR')}
          </span>
        )}
      </span>
      <span className="truncate">{label}</span>
    </button>
  );
}

function GuideLauncherButton() {
  const { openGuide } = useHelpGuide();
  return (
    <button
      type="button"
      onClick={() => openGuide()}
      aria-label="باز کردن راهنمای برنامه"
      title="راهنمای برنامه"
      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border bm-btn-secondary shrink-0"
    >
      <HelpCircle className="h-4 w-4 bm-accent-text" />
    </button>
  );
}

export default function App() {
  return (
    <BankManagerProvider>
      <BankManagerShell />
    </BankManagerProvider>
  );
}
