import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  CalendarClock,
  Coffee,
  FlaskConical,
  HandCoins,
  Home,
  ListOrdered,
  Lock,
  Moon,
  PieChart,
  PiggyBank,
  Plus,
  RefreshCw,
  ScanLine,
  Search,
  Settings,
  Sun,
  Tags,
  Target,
  Trophy,
  Wallet,
} from 'lucide-react';
import type { AppScreen, Transaction, TransactionType } from './types';
import { WalletProvider, useWallet } from './store/useWalletStore';
import { useT, type TranslationKey } from './i18n/translations';
import { syncDocumentSeo } from './utils/seo';
import { HomeView } from './views/HomeView';
import { AccountsView } from './views/AccountsView';
import { TransactionsView } from './views/TransactionsView';
import { AnalyticsView, type AnalyticsDrilldownFilter } from './views/AnalyticsView';
import { BudgetsView } from './views/BudgetsView';
import { SavingGoalsView } from './views/SavingGoalsView';
import { CategoriesView } from './views/CategoriesView';
import { LoansView } from './views/LoansView';
import { PlannedPaymentsView } from './views/PlannedPaymentsView';
import { ExchangeRatesView } from './views/ExchangeRatesView';
import { SyncView } from './views/SyncView';
import { SettingsView } from './views/SettingsView';
import { TransactionModal } from './components/TransactionModal';
import { ToastContainer } from './components/ToastContainer';
import { CommandPalette } from './components/CommandPalette';
import { LockScreen } from './components/LockScreen';
import { OnboardingWizardModal } from './components/OnboardingWizardModal';
import { BankCsvImportModal } from './components/BankCsvImportModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ReceiptScannerModal } from './components/ReceiptScannerModal';
import { MonthlyWrapUpModal } from './components/MonthlyWrapUpModal';

const VALID_SCREENS: AppScreen[] = [
  'home',
  'accounts',
  'transactions',
  'analytics',
  'budgets',
  'goals',
  'categories',
  'loans',
  'planned',
  'exchange-rates',
  'sync',
  'settings',
];

const NAV_ITEMS: { id: AppScreen; labelKey: TranslationKey; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'home', labelKey: 'nav_home', icon: Home },
  { id: 'accounts', labelKey: 'nav_accounts', icon: Wallet },
  { id: 'transactions', labelKey: 'nav_transactions', icon: ListOrdered },
  { id: 'analytics', labelKey: 'nav_analytics', icon: PieChart },
  { id: 'budgets', labelKey: 'nav_budgets', icon: Target },
  { id: 'goals', labelKey: 'nav_goals', icon: PiggyBank },
  { id: 'categories', labelKey: 'nav_categories', icon: Tags },
  { id: 'loans', labelKey: 'nav_loans', icon: HandCoins },
  { id: 'planned', labelKey: 'nav_planned', icon: CalendarClock },
  { id: 'exchange-rates', labelKey: 'nav_rates', icon: RefreshCw },
  { id: 'sync', labelKey: 'nav_sync', icon: Lock },
  { id: 'settings', labelKey: 'nav_settings', icon: Settings },
];

function getScreenFromHash(): AppScreen {
  if (typeof window === 'undefined') return 'home';
  const raw = window.location.hash.replace(/^#\/?/, '').trim() as AppScreen;
  return VALID_SCREENS.includes(raw) ? raw : 'home';
}

const AppContent: React.FC = () => {
  const {
    data,
    hasUnsyncedChanges,
    updateSettings,
    isDemoMode,
    exitDemoMode,
    isLocalVaultLocked,
  } = useWallet();
  const { t, lang } = useT();
  const isDe = lang === 'de';

  const [screen, setScreen] = useState<AppScreen>(getScreenFromHash);
  const [trnModalOpen, setTrnModalOpen] = useState(false);
  const [trnModalType, setTrnModalType] = useState<TransactionType>('EXPENSE');
  const [editingTrn, setEditingTrn] = useState<Transaction | null>(null);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [bankCsvModalOpen, setBankCsvModalOpen] = useState(false);
  const [receiptScannerOpen, setReceiptScannerOpen] = useState(false);
  const [wrapUpOpen, setWrapUpOpen] = useState(false);
  const [txFilterPreset, setTxFilterPreset] = useState<{
    accountId?: string;
    categoryId?: string;
    type?: 'ALL' | TransactionType;
    tag?: string;
    nonce: number;
  }>({ nonce: 0 });

  const hasPin = Boolean(data.settings.pinHash && data.settings.pinSalt);
  const [locked, setLocked] = useState<boolean>(() =>
    Boolean(isLocalVaultLocked || (data.settings.pinHash && data.settings.pinSalt))
  );
  const [privacyBlur, setPrivacyBlur] = useState(false);
  const prevHasPinRef = useRef(hasPin);

  // Sync lock state when encrypted local vault is locked or PIN hydrates from IndexedDB
  useEffect(() => {
    if (isLocalVaultLocked) {
      setLocked(true);
      return;
    }
    if (!hasPin) {
      setLocked(false);
    } else if (!prevHasPinRef.current && screen !== 'settings') {
      setLocked(true);
    }
    prevHasPinRef.current = hasPin;
  }, [hasPin, screen, isLocalVaultLocked]);

  // Inactivity auto-lock timer
  useEffect(() => {
    const mins = data.settings.autoLockMinutes ?? 0;
    if (!hasPin || locked || mins <= 0) return;

    let timer = window.setTimeout(() => setLocked(true), mins * 60 * 1000);
    const resetTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setLocked(true), mins * 60 * 1000);
    };

    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((evt) => window.addEventListener(evt, resetTimer, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((evt) => window.removeEventListener(evt, resetTimer));
    };
  }, [data.settings.autoLockMinutes, hasPin, locked]);

  // Open onboarding wizard automatically for brand-new empty wallets (unless locked or in demo mode)
  useEffect(() => {
    if (!locked && !isLocalVaultLocked && !isDemoMode && data.accounts.length === 0 && !data.settings.onboardingDismissed) {
      setOnboardingOpen(true);
    }
  }, [data.accounts.length, data.settings.onboardingDismissed, locked, isLocalVaultLocked, isDemoMode]);

  useEffect(() => {
    const onBlur = () => {
      if (data.settings.autoLockOnBlur) {
        setPrivacyBlur(true);
      }
    };
    const onFocus = () => {
      setPrivacyBlur(false);
    };
    const onVisibility = () => {
      if (document.hidden) {
        if (data.settings.autoLockOnBlur) {
          setPrivacyBlur(true);
          if (hasPin) setLocked(true);
        }
      } else {
        setPrivacyBlur(false);
      }
    };
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [data.settings.autoLockOnBlur, hasPin]);

  useEffect(() => {
    const onHashChange = () => {
      setScreen(getScreenFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    syncDocumentSeo(screen, lang);
  }, [screen, lang]);

  const showLockScreen = (locked && hasPin) || isLocalVaultLocked;

  useEffect(() => {
    if (showLockScreen) {
      setPaletteOpen(false);
    }
  }, [showLockScreen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showLockScreen) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showLockScreen]);

  const openNewTransaction = (type: TransactionType) => {
    setEditingTrn(null);
    setTrnModalType(type);
    setQuickAddOpen(false);
    setTrnModalOpen(true);
  };

  const openEditTransaction = (trn: Transaction) => {
    setEditingTrn(trn);
    setTrnModalType(trn.type);
    setTrnModalOpen(true);
  };

  const handleNavigate = (next: AppScreen) => {
    if (next !== 'transactions') {
      setTxFilterPreset((prev) => ({ nonce: prev.nonce + 1 }));
    }
    if (window.location.hash !== `#/${next}`) {
      window.location.hash = `#/${next}`;
    }
    setScreen(next);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const navigateWithTransactionFilter = (filter: AnalyticsDrilldownFilter & { accountId?: string }) => {
    setTxFilterPreset((prev) => ({
      accountId: filter.accountId,
      categoryId: filter.categoryId,
      type: filter.type,
      tag: filter.tag,
      nonce: prev.nonce + 1,
    }));
    if (window.location.hash !== '#/transactions') {
      window.location.hash = '#/transactions';
    }
    setScreen('transactions');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const toggleThemeQuick = () => {
    const isDark = data.settings.theme === 'DARK' || data.settings.theme === 'AMOLED_DARK';
    updateSettings({ theme: isDark ? 'LIGHT' : 'DARK' });
  };

  const toggleLanguageQuick = () => {
    updateSettings({ language: lang === 'de' ? 'en' : 'de' });
  };

  const safeSupportUrl =
    data.settings.supportUrl && /^https?:\/\/.+/i.test(data.settings.supportUrl.trim())
      ? data.settings.supportUrl.trim()
      : null;

  return (
    <>
      <div
        className={`min-h-screen flex bg-[#FAFAFC] dark:bg-[#09090A] text-[#09090A] dark:text-[#FAFAFC] transition-[filter] duration-150 ${
          privacyBlur && data.settings.autoLockOnBlur ? 'blur-md select-none pointer-events-none' : ''
        }`}
      >
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex surface-sidebar flex-col w-[240px] shrink-0 border-r border-[#EBEBF0] dark:border-[#222226] bg-white dark:bg-[#0F0F11] sticky top-0 h-screen">
          <div className="px-5 py-5 flex items-center justify-between border-b border-[#EBEBF0] dark:border-[#222226]">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/ivy_libre_icon.jpg"
                alt="Ivy Libre"
                className="w-8 h-8 rounded-lg object-cover shrink-0"
              />
              <span className="text-base font-extrabold tracking-tight whitespace-nowrap">Ivy Libre</span>
            </div>
            <button
              type="button"
              onClick={toggleLanguageQuick}
              title="Switch DE / EN"
              className="px-2 py-0.5 rounded border border-[#EBEBF0] dark:border-[#2A2A2E] text-[10px] font-mono font-bold text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC]"
            >
              {lang.toUpperCase()}
            </button>
          </div>

          <div className="px-3 pt-4 pb-2 space-y-2">
            <button
              type="button"
              onClick={() => openNewTransaction('EXPENSE')}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs font-bold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] transition-colors"
            >
              <Plus className="w-4 h-4" />
              {t('new_transaction')}
            </button>
            <button
              type="button"
              onClick={() => setReceiptScannerOpen(true)}
              className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold border border-[#12B880]/40 text-[#12B880] hover:bg-[#12B880]/10 transition-colors"
            >
              <ScanLine className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{isDe ? 'Beleg / QR scannen' : 'Scan Receipt / QR'}</span>
            </button>
            <button
              type="button"
              onClick={() => setWrapUpOpen(true)}
              className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold border border-[#5C3DF5]/40 text-[#5C3DF5] hover:bg-[#5C3DF5]/10 transition-colors"
            >
              <Trophy className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{isDe ? 'Rückblick & Tipps' : 'Wrap-Up & Tips'}</span>
            </button>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs border border-[#EBEBF0] dark:border-[#242428] bg-[#FAFAFC] dark:bg-[#141416] text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] transition-colors"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t('search_shortcut')}</span>
              </span>
              <kbd className="text-[10px] font-mono opacity-75">⌘K</kbd>
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = screen === item.id;
              const showUnsyncedTint = item.id === 'sync' && hasUnsyncedChanges && Boolean(data.settings.webdav?.url);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#5C3DF5]/12 text-[#5C3DF5] font-semibold'
                      : 'text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] hover:bg-[#EBEBF0]/55 dark:hover:bg-[#1C1C1F]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{t(item.labelKey)}</span>
                  </span>
                  {showUnsyncedTint && (
                    <span className="text-[10px] font-mono text-[#F57A3D]" title={t('unsynced_changes')}>
                      •
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="px-3 py-3 border-t border-[#EBEBF0] dark:border-[#222226] space-y-1.5">
            {safeSupportUrl && (
              <a
                href={safeSupportUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold text-[#F57A3D] bg-[#F57A3D]/10 hover:bg-[#F57A3D]/15 transition-colors"
              >
                <span>{isDe ? 'Kaffee ausgeben' : 'Buy Me a Coffee'}</span>
                <Coffee className="w-4 h-4 shrink-0" />
              </a>
            )}
            <PWAInstallButton compact />
            {hasPin && (
              <button
                type="button"
                onClick={() => setLocked(true)}
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] hover:bg-[#EBEBF0]/55 dark:hover:bg-[#1C1C1F] transition-colors"
              >
                <span>{isDe ? 'App sperren' : 'Lock App'}</span>
                <Lock className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={toggleThemeQuick}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] hover:bg-[#EBEBF0]/55 dark:hover:bg-[#1C1C1F] transition-colors"
            >
              <span>{data.settings.theme === 'DARK' || data.settings.theme === 'AMOLED_DARK' ? t('light_mode') : t('dark_mode')}</span>
              {data.settings.theme === 'DARK' || data.settings.theme === 'AMOLED_DARK' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Persistent Demo Sandbox Banner */}
          {isDemoMode && (
            <div className="bg-[#5C3DF5] text-white px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 font-medium">
                <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                {isDe
                  ? 'Demo-Sandbox aktiv — Deine echten Daten sind sicher pausiert und werden nicht überschrieben.'
                  : 'Demo Sandbox active — Your real data is safely paused and untouched.'}
              </span>
              <button
                type="button"
                onClick={exitDemoMode}
                className="px-2.5 py-1 rounded bg-white text-[#5C3DF5] font-bold hover:bg-white/90 transition-colors whitespace-nowrap"
              >
                {isDe ? 'Demo beenden' : 'Exit Demo'}
              </button>
            </div>
          )}

          {/* Mobile Header */}
          <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-white/95 dark:bg-[#0F0F11]/95 backdrop-blur border-b border-[#EBEBF0] dark:border-[#222226]">
            <div className="flex items-center gap-2">
              <img src="/ivy_libre_icon.jpg" alt="Ivy Libre" className="w-7 h-7 rounded-lg" />
              <span className="text-sm font-extrabold tracking-tight">Ivy Libre</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setReceiptScannerOpen(true)}
                aria-label={isDe ? 'Beleg oder QR scannen' : 'Scan receipt or QR'}
                title={isDe ? 'Beleg / QR scannen' : 'Scan Receipt / QR'}
                className="p-2 rounded-lg text-[#12B880] hover:bg-[#12B880]/10"
              >
                <ScanLine className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setWrapUpOpen(true)}
                aria-label={isDe ? 'Rückblick & Tipps' : 'Wrap-Up & Tips'}
                title={isDe ? 'Rückblick & Tipps' : 'Wrap-Up & Tips'}
                className="p-2 rounded-lg text-[#5C3DF5] hover:bg-[#5C3DF5]/10"
              >
                <Trophy className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                aria-label="Search"
                className="p-2 rounded-lg text-[#74747A] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#1C1C1F]"
              >
                <Search className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={toggleLanguageQuick}
                className="px-2 py-1 rounded text-[11px] font-mono font-bold text-[#74747A] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#1C1C1F]"
              >
                {lang.toUpperCase()}
              </button>
              <button
                type="button"
                onClick={toggleThemeQuick}
                aria-label="Toggle theme"
                className="p-2 rounded-lg text-[#74747A] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#1C1C1F]"
              >
                {data.settings.theme === 'DARK' || data.settings.theme === 'AMOLED_DARK' ? (
                  <Sun className="w-4 h-4" />
                ) : (
                  <Moon className="w-4 h-4" />
                )}
              </button>
              {safeSupportUrl && (
                <a
                  href={safeSupportUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={isDe ? 'Kaffee ausgeben' : 'Buy Me a Coffee'}
                  aria-label={isDe ? 'Kaffee ausgeben' : 'Buy Me a Coffee'}
                  className="p-2 rounded-lg text-[#F57A3D] hover:bg-[#F57A3D]/10"
                >
                  <Coffee className="w-4 h-4" />
                </a>
              )}
              {hasPin && (
                <button
                  type="button"
                  onClick={() => setLocked(true)}
                  aria-label="Lock app"
                  className="p-2 rounded-lg text-[#74747A] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#1C1C1F]"
                >
                  <Lock className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => handleNavigate('settings')}
                aria-label="Settings"
                className="p-2 rounded-lg text-[#74747A] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#1C1C1F]"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* Secondary Horizontal Navigation Bar on Tablet/Mobile */}
          <div className="lg:hidden overflow-x-auto px-4 py-2 border-b border-[#EBEBF0] dark:border-[#222226] bg-white dark:bg-[#0F0F11] flex items-center gap-1.5">
            {NAV_ITEMS.filter((i) => i.id !== 'settings').map((item) => {
              const active = screen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-[#5C3DF5] text-white'
                      : 'text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC]'
                  }`}
                >
                  {t(item.labelKey)}
                </button>
              );
            })}
          </div>

          <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10 max-w-[1280px] w-full mx-auto">
            {screen === 'home' && (
              <HomeView
                onOpenNewTransaction={openNewTransaction}
                onEditTransaction={openEditTransaction}
                onNavigate={handleNavigate}
                onOpenOnboarding={() => setOnboardingOpen(true)}
              />
            )}
            {screen === 'accounts' && (
              <AccountsView
                onFilterTransactionsByAccount={(accId) => {
                  navigateWithTransactionFilter({ accountId: accId });
                }}
              />
            )}
            {screen === 'transactions' && (
              <TransactionsView
                key={`tx-${txFilterPreset.nonce}`}
                initialAccountFilter={txFilterPreset.accountId ?? ''}
                initialCategoryFilter={txFilterPreset.categoryId ?? ''}
                initialTypeFilter={txFilterPreset.type ?? 'ALL'}
                initialTagFilter={txFilterPreset.tag ?? ''}
                onOpenNewTransaction={openNewTransaction}
                onEditTransaction={openEditTransaction}
              />
            )}
            {screen === 'analytics' && (
              <AnalyticsView
                onDrilldownToTransactions={(filter) => {
                  navigateWithTransactionFilter(filter);
                }}
              />
            )}
            {screen === 'budgets' && <BudgetsView />}
            {screen === 'goals' && <SavingGoalsView />}
            {screen === 'categories' && <CategoriesView />}
            {screen === 'loans' && <LoansView />}
            {screen === 'planned' && <PlannedPaymentsView />}
            {screen === 'exchange-rates' && <ExchangeRatesView />}
            {screen === 'sync' && <SyncView />}
            {screen === 'settings' && (
              <SettingsView onOpenOnboarding={() => setOnboardingOpen(true)} />
            )}
          </main>
        </div>

        {/* Mobile Bottom Navigation Bar with Quick Add */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 flex items-center justify-around px-2 py-2 bg-white/95 dark:bg-[#0F0F11]/95 backdrop-blur border-t border-[#EBEBF0] dark:border-[#222226]">
          {([
            { id: 'home' as AppScreen, label: t('nav_home'), icon: Home },
            { id: 'accounts' as AppScreen, label: t('nav_accounts'), icon: Wallet },
          ]).map((item) => {
            const Icon = item.icon;
            const active = screen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-lg text-[11px] font-semibold ${
                  active ? 'text-[#5C3DF5]' : 'text-[#74747A]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setQuickAddOpen((v) => !v)}
            aria-label="Quick add transaction"
            className="w-11 h-11 rounded-full bg-[#5C3DF5] text-white flex items-center justify-center shadow-md -mt-4 hover:bg-[#4D33CC] transition-transform active:scale-95"
          >
            <Plus className={`w-5 h-5 transition-transform ${quickAddOpen ? 'rotate-45' : ''}`} />
          </button>

          {([
            { id: 'transactions' as AppScreen, label: t('nav_transactions'), icon: ListOrdered },
            { id: 'analytics' as AppScreen, label: t('nav_analytics'), icon: PieChart },
          ]).map((item) => {
            const Icon = item.icon;
            const active = screen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-lg text-[11px] font-semibold ${
                  active ? 'text-[#5C3DF5]' : 'text-[#74747A]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Mobile Quick Add Action Sheet (includes Scan Receipt/QR & Wrap-Up) */}
        {quickAddOpen && (
          <div
            className="lg:hidden fixed inset-0 z-40 bg-black/40 flex items-end justify-center pb-20 px-4"
            onClick={() => setQuickAddOpen(false)}
          >
            <div
              className="w-full max-w-sm space-y-2 p-3 rounded-xl bg-white dark:bg-[#141416] border border-[#EBEBF0] dark:border-[#2A2A2E] shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => openNewTransaction('INCOME')}
                  className="flex flex-col items-center gap-1.5 p-3 rounded-lg bg-[#12B880] text-white text-xs font-bold"
                >
                  <Plus className="w-4 h-4" />
                  {t('income')}
                </button>
                <button
                  type="button"
                  onClick={() => openNewTransaction('EXPENSE')}
                  className="flex flex-col items-center gap-1.5 p-3 rounded-lg bg-[#F53D3D] text-white text-xs font-bold"
                >
                  <Plus className="w-4 h-4" />
                  {t('expenses')}
                </button>
                <button
                  type="button"
                  onClick={() => openNewTransaction('TRANSFER')}
                  className="flex flex-col items-center gap-1.5 p-3 rounded-lg bg-[#5C3DF5] text-white text-xs font-bold"
                >
                  <ArrowLeftRight className="w-4 h-4" />
                  {t('transfer')}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setQuickAddOpen(false);
                    setReceiptScannerOpen(true);
                  }}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg border border-[#12B880]/40 text-[#12B880] text-xs font-bold"
                >
                  <ScanLine className="w-4 h-4" />
                  {isDe ? 'Beleg / QR' : 'Scan / QR'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickAddOpen(false);
                    setWrapUpOpen(true);
                  }}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg border border-[#5C3DF5]/40 text-[#5C3DF5] text-xs font-bold"
                >
                  <Trophy className="w-4 h-4" />
                  {isDe ? 'Rückblick' : 'Wrap-Up'}
                </button>
              </div>
            </div>
          </div>
        )}

        <TransactionModal
          open={trnModalOpen}
          onClose={() => {
            setTrnModalOpen(false);
            setEditingTrn(null);
          }}
          initialType={trnModalType}
          editing={editingTrn}
        />

        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          onNavigate={handleNavigate}
          onOpenNewTransaction={openNewTransaction}
          onEditTransaction={openEditTransaction}
        />

        <OnboardingWizardModal
          open={onboardingOpen}
          onClose={() => setOnboardingOpen(false)}
          onOpenCsvImport={() => setBankCsvModalOpen(true)}
        />

        <BankCsvImportModal
          open={bankCsvModalOpen}
          onClose={() => setBankCsvModalOpen(false)}
        />

        <ReceiptScannerModal
          open={receiptScannerOpen}
          onClose={() => setReceiptScannerOpen(false)}
        />

        <MonthlyWrapUpModal
          open={wrapUpOpen}
          onClose={() => setWrapUpOpen(false)}
        />

        <OfflineIndicator />
        <ToastContainer />
      </div>
      {showLockScreen && <LockScreen onUnlock={() => setLocked(false)} />}
    </>
  );
};

export default function App() {
  return (
    <WalletProvider>
      <AppContent />
    </WalletProvider>
  );
}
