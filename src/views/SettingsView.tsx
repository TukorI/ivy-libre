import React, { useRef, useState } from 'react';
import { Download, Upload, RotateCcw, Trash2, ShieldCheck, Lock, Coffee, ExternalLink, Sparkles } from 'lucide-react';
import { COMMON_CURRENCIES, type FeatureFlags, type IvyWalletData, type ThemeMode } from '../types';
import { useWallet } from '../store/useWalletStore';
import { downloadFile, exportTransactionsToCsv } from '../utils/csv';
import { hashPin } from '../utils/pin';
import { BankCsvImportModal } from '../components/BankCsvImportModal';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { useT } from '../i18n/translations';

function isSafeHttpUrl(url: string): boolean {
  return /^https?:\/\/.+/i.test(url.trim());
}

interface SettingsViewProps {
  onOpenOnboarding?: () => void;
}

const FEATURE_META: { key: keyof FeatureFlags; label: string; description: string }[] = [
  { key: 'sortCategoriesAscending', label: 'Sort categories A–Z', description: 'Show categories in alphabetical order on entry forms and the categories page.' },
  { key: 'compactAccountsMode', label: 'Compact account cards', description: 'Render accounts in a denser grid without monthly breakdown lines.' },
  { key: 'compactCategoriesMode', label: 'Compact category cards', description: 'Use a more condensed layout for the Categories page.' },
  { key: 'showTitleSuggestions', label: 'Previous title suggestions', description: 'Suggest matching titles from your local history while adding transactions.' },
  { key: 'showCategorySearchBar', label: 'Search within categories', description: 'Show a live search input on the Categories screen.' },
  { key: 'hideTotalBalance', label: 'Hide account total balance', description: 'Hide the combined balance line in the Accounts page header.' },
  { key: 'showDecimalNumber', label: 'Show decimal digits', description: 'Display cents/decimals in formatted currency amounts.' },
  { key: 'showAccountColorsInTransactions', label: 'Colorful account labels', description: 'Tint account names using each account’s chosen color in transaction lists.' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({ onOpenOnboarding }) => {
  const {
    data,
    updateSettings,
    updateFeatures,
    replaceAllData,
    resetDemoData,
    clearAllData,
    notify,
  } = useWallet();
  const { t, lang } = useT();

  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);
  const [supportUrlDraft, setSupportUrlDraft] = useState(data.settings.supportUrl ?? '');
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const handleSetPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newPin.replace(/\D/g, '');
    if (cleaned.length < 4 || cleaned.length > 8) {
      notify('PIN must be 4 to 8 digits', 'error');
      return;
    }
    setSavingPin(true);
    try {
      const { hash, salt } = await hashPin(cleaned);
      updateSettings({ pinHash: hash, pinSalt: salt });
      setNewPin('');
      notify('Local PIN protection enabled', 'success');
    } finally {
      setSavingPin(false);
    }
  };

  const handleRemovePin = () => {
    updateSettings({ pinHash: undefined, pinSalt: undefined, autoLockOnBlur: false });
    notify('Local PIN lock removed', 'info');
  };

  const handleSaveSupportUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = supportUrlDraft.trim();
    if (!trimmed) {
      updateSettings({ supportUrl: undefined });
      notify('Support link cleared', 'info');
      return;
    }
    if (!isSafeHttpUrl(trimmed)) {
      notify('Please enter a valid https:// or http:// URL', 'error');
      return;
    }
    updateSettings({ supportUrl: trimmed });
    notify('Support link saved', 'success');
  };

  const handleExportCsv = () => {
    const csv = exportTransactionsToCsv(data.transactions, data.accounts, data.categories);
    downloadFile(csv, `ivy-libre-export-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8');
    notify(`Exported ${data.transactions.length} transactions`, 'success');
  };

  const handleExportBackup = () => {
    downloadFile(
      JSON.stringify(data, null, 2),
      `ivy-libre-backup-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json'
    );
    notify('JSON backup downloaded', 'success');
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as IvyWalletData;
      if (!Array.isArray(parsed.accounts) || !Array.isArray(parsed.transactions)) {
        notify('Invalid backup JSON format', 'error');
        return;
      }
      replaceAllData(parsed);
    } catch {
      notify('Could not parse backup file', 'error');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#09090A] dark:text-[#FAFAFC]">{t('settings_title')}</h1>
          <p className="text-xs text-[#74747A] mt-0.5">
            Preferences, appearance, privacy controls, and local IndexedDB backup.
          </p>
        </div>
        <PWAInstallButton />
      </div>

      {/* 100% FOSS & Privacy Guarantee Card */}
      <section className="surface-card rounded-xl border border-[#12B880]/30 bg-gradient-to-br from-[#12B880]/10 via-transparent to-transparent p-5 space-y-3">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-[#12B880] text-white flex items-center justify-center font-bold text-base shadow-xs">
            🌿
          </span>
          <div>
            <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">100% Free & Open Source (FOSS)</h2>
            <p className="text-xs text-[#12B880] font-semibold">Local-First Privacy · Zero Telemetry · Zero Cloud Tracking</p>
          </div>
        </div>
        <p className="text-xs text-[#74747A] leading-relaxed">
          Ivy Libre is fully open-source and stores all financial records securely in your browser's encrypted local IndexedDB and localStorage. No tracking pixels, no telemetry, and no third-party cloud servers. Your data stays 100% on your device under your complete control.
        </p>
        <div className="flex items-center gap-3 pt-1">
          <a
            href="https://github.com"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#12B880]/15 text-[#12B880] hover:bg-[#12B880]/25 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            View Source Code (FOSS)
          </a>
          {onOpenOnboarding && (
            <button
              type="button"
              onClick={onOpenOnboarding}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#12B880]/40 text-[#09090A] dark:text-[#FAFAFC] hover:bg-[#12B880]/10 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#12B880]" />
              Launch Setup Wizard
            </button>
          )}
        </div>
      </section>

      {/* General Settings */}
      <section className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">General</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">Wallet Name</label>
            <input
              type="text"
              value={data.settings.name}
              onChange={(e) => updateSettings({ name: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">Base Currency</label>
            <select
              value={data.settings.currency}
              onChange={(e) => updateSettings({ currency: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
            >
              {COMMON_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">
              Buffer Goal ({data.settings.currency})
            </label>
            <input
              type="number"
              min="0"
              step="100"
              value={data.settings.bufferAmount}
              onChange={(e) => updateSettings({ bufferAmount: Math.max(0, parseFloat(e.target.value) || 0) })}
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">Start Day of Month (1–28)</label>
            <input
              type="number"
              min="1"
              max="28"
              value={data.settings.startDayOfMonth}
              onChange={(e) =>
                updateSettings({ startDayOfMonth: Math.min(28, Math.max(1, parseInt(e.target.value, 10) || 1)) })
              }
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono tabular-nums"
            />
          </div>
        </div>

        {/* Theme & Language Switchers */}
        <div className="pt-2 flex flex-wrap gap-6">
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-2">Appearance Theme</label>
            <div className="inline-flex flex-wrap rounded-lg bg-[#EBEBF0]/70 dark:bg-[#1C1C1F] p-1 gap-1 text-xs font-semibold">
              {([
                ['LIGHT', 'Light'],
                ['DARK', 'Dark'],
                ['AMOLED_DARK', 'AMOLED Black'],
                ['AUTO', 'System Auto'],
              ] as [ThemeMode, string][]).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updateSettings({ theme: mode })}
                  className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap ${
                    data.settings.theme === mode
                      ? 'bg-white dark:bg-[#2E2E33] text-[#09090A] dark:text-[#FAFAFC] shadow-xs'
                      : 'text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-2">{t('language_label')}</label>
            <div className="inline-flex rounded-lg bg-[#EBEBF0]/70 dark:bg-[#1C1C1F] p-1 gap-1 text-xs font-semibold">
              {([
                ['de', 'Deutsch'],
                ['en', 'English'],
              ] as const).map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => updateSettings({ language: code })}
                  className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap ${
                    lang === code
                      ? 'bg-white dark:bg-[#2E2E33] text-[#09090A] dark:text-[#FAFAFC] shadow-xs'
                      : 'text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Feature Flags (IvyFeatures) */}
      <section className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5">
        <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC] mb-3">Interface Features</h2>
        <div className="divide-y divide-[#EBEBF0] dark:divide-[#242428]">
          {FEATURE_META.map((item) => (
            <label key={item.key} className="flex items-center justify-between gap-4 py-3 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-[#09090A] dark:text-[#FAFAFC]">{item.label}</p>
                <p className="text-xs text-[#74747A]">{item.description}</p>
              </div>
              <input
                type="checkbox"
                checked={data.features[item.key]}
                onChange={(e) => updateFeatures({ [item.key]: e.target.checked })}
                className="w-4 h-4 accent-[#5C3DF5] shrink-0"
              />
            </label>
          ))}
        </div>
      </section>

      {/* Import / Export / Backup */}
      <section className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">Data Portability & Backup</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={handleExportCsv}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F]"
          >
            <Download className="w-4 h-4" />
            Export Transactions (Ivy CSV)
          </button>
          <button
            type="button"
            onClick={() => setCsvModalOpen(true)}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F]"
          >
            <Upload className="w-4 h-4" />
            Import Bank CSV (ING, DKB, N26, Revolut…)
          </button>
          <button
            type="button"
            onClick={handleExportBackup}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F]"
          >
            <Download className="w-4 h-4" />
            Download Full Backup (JSON)
          </button>
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F]"
          >
            <Upload className="w-4 h-4" />
            Restore Backup (JSON)
          </button>
        </div>

        <input ref={jsonInputRef} type="file" accept=".json,application/json" onChange={handleImportBackup} className="hidden" />

        <div className="pt-4 border-t border-[#EBEBF0] dark:border-[#242428] flex flex-wrap gap-3">
          {onOpenOnboarding && (
            <button
              type="button"
              onClick={onOpenOnboarding}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {lang === 'de' ? 'Einrichtungs-Assistent' : 'Setup Wizard'}
            </button>
          )}
          <button
            type="button"
            onClick={resetDemoData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] text-[#09090A] dark:text-[#FAFAFC] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restore Sample Data
          </button>
          <button
            type="button"
            onClick={clearAllData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-[#F53D3D] border border-[#F53D3D]/30 hover:bg-[#F53D3D]/10"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear All Local Data
          </button>
        </div>
      </section>

      {/* Local PIN Lock & Privacy Blur */}
      <section className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#5C3DF5]" />
            <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">
              {lang === 'de' ? 'Lokale PIN-Sperre & Datenschutz' : 'Local PIN Lock & Privacy'}
            </h2>
          </div>
          {data.settings.pinHash && (
            <span className="text-[11px] font-semibold text-[#12B880]">
              {lang === 'de' ? 'Aktiv' : 'Active'}
            </span>
          )}
        </div>

        <form onSubmit={handleSetPin} className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[180px]">
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">
              {data.settings.pinHash
                ? lang === 'de'
                  ? 'Neuer PIN (4–8 Ziffern)'
                  : 'New PIN (4–8 digits)'
                : lang === 'de'
                  ? 'PIN festlegen (4–8 Ziffern)'
                  : 'Set PIN (4–8 digits)'}
            </label>
            <input
              type="password"
              inputMode="numeric"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
              placeholder="••••"
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono tracking-widest"
            />
          </div>
          <button
            type="submit"
            disabled={savingPin || newPin.length < 4}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] disabled:opacity-40"
          >
            {data.settings.pinHash
              ? lang === 'de'
                ? 'PIN ändern'
                : 'Update PIN'
              : lang === 'de'
                ? 'PIN aktivieren'
                : 'Enable PIN'}
          </button>
          {data.settings.pinHash && (
            <button
              type="button"
              onClick={handleRemovePin}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-[#F53D3D] border border-[#F53D3D]/30 hover:bg-[#F53D3D]/10"
            >
              {lang === 'de' ? 'PIN entfernen' : 'Remove PIN'}
            </button>
          )}
        </form>

        <label className="flex items-center justify-between gap-4 pt-2 border-t border-[#EBEBF0] dark:border-[#242428] cursor-pointer">
          <div>
            <p className="text-sm font-medium text-[#09090A] dark:text-[#FAFAFC]">
              {lang === 'de' ? 'Auto-Blur & Sperre beim Tab-Wechsel' : 'Auto-blur & lock when switching tabs'}
            </p>
            <p className="text-xs text-[#74747A]">
              {lang === 'de'
                ? 'Macht Beträge unscharf, wenn das Fenster den Fokus verliert, und sperrt bei gesetztem PIN.'
                : 'Blurs amounts when window loses focus and locks on tab switch if a PIN is set.'}
            </p>
          </div>
          <input
            type="checkbox"
            checked={Boolean(data.settings.autoLockOnBlur)}
            onChange={(e) => updateSettings({ autoLockOnBlur: e.target.checked })}
            className="w-4 h-4 accent-[#5C3DF5] shrink-0"
          />
        </label>
      </section>

      {/* Buy Me a Coffee / Supporter Link */}
      <section className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Coffee className="w-4 h-4 text-[#F57A3D]" />
          <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">
            {lang === 'de' ? 'Buy Me a Coffee / Unterstützer-Link' : 'Buy Me a Coffee / Support Link'}
          </h2>
        </div>
        <p className="text-xs text-[#74747A]">
          {lang === 'de'
            ? 'Hinterlege deinen eigenen Buy-Me-a-Coffee- oder GitHub-Sponsors-Link, um ihn optional in der Seitenleiste anzuzeigen.'
            : 'Add your own Buy Me a Coffee or GitHub Sponsors URL to show an optional support link in the sidebar.'}
        </p>
        <form onSubmit={handleSaveSupportUrl} className="flex flex-wrap items-center gap-2">
          <input
            type="url"
            value={supportUrlDraft}
            onChange={(e) => setSupportUrlDraft(e.target.value)}
            placeholder="https://buymeacoffee.com/yourname"
            className="flex-1 min-w-[220px] px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#09090A] dark:bg-[#FAFAFC] text-white dark:text-[#09090A] hover:opacity-90"
          >
            {lang === 'de' ? 'Speichern' : 'Save'}
          </button>
          {data.settings.supportUrl && (
            <button
              type="button"
              onClick={() => {
                setSupportUrlDraft('');
                updateSettings({ supportUrl: undefined });
              }}
              className="px-3 py-2 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC]"
            >
              {lang === 'de' ? 'Entfernen' : 'Clear'}
            </button>
          )}
        </form>
        {data.settings.supportUrl && isSafeHttpUrl(data.settings.supportUrl) && (
          <a
            href={data.settings.supportUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F57A3D] hover:underline"
          >
            <Coffee className="w-3.5 h-3.5" />
            {data.settings.supportUrl}
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </section>

      {/* FOSS & Privacy Verification Notice */}
      <section className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[#12B880] shrink-0 mt-0.5" />
        <div className="space-y-1 text-xs text-[#74747A]">
          <p className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">
            Open-Source & Tracking-Free (FOSS)
          </p>
          <p>
            All Firebase, Google Services, Crashlytics, Play Store dependencies, polls, and external font CDNs have been removed. Your financial data stays exclusively in your browser’s local IndexedDB.
          </p>
          <p>
            Optional external requests only run when you explicitly click Sync EUR Rates or push/pull your AES-256-GCM encrypted WebDAV/Nextcloud vault.
          </p>
        </div>
      </section>

      <BankCsvImportModal open={csvModalOpen} onClose={() => setCsvModalOpen(false)} />
    </div>
  );
};
