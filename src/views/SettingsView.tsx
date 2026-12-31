import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Upload,
  Trash2,
  ShieldCheck,
  Lock,
  Coffee,
  ExternalLink,
  Sparkles,
  Fingerprint,
  KeyRound,
  FlaskConical,
  ScanLine,
  CloudDownload,
  CheckCircle2,
} from 'lucide-react';
import { COMMON_CURRENCIES, type FeatureFlags, type IvyWalletData, type ThemeMode } from '../types';
import { useWallet } from '../store/useWalletStore';
import { downloadFile, exportTransactionsToCsv } from '../utils/csv';
import { isWebAuthnPlatformAvailable, registerBiometricCredential } from '../utils/pin';
import { getOcrCacheStatus, prewarmLocalReceiptOcr, type OcrCacheStatus } from '../utils/receiptParser';
import { BankCsvImportModal } from '../components/BankCsvImportModal';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { useT } from '../i18n/translations';

function isSafeHttpUrl(url: string): boolean {
  return /^https?:\/\/.+/i.test(url.trim());
}

interface SettingsViewProps {
  onOpenOnboarding?: () => void;
}

const FEATURE_META: {
  key: keyof FeatureFlags;
  labelDe: string;
  labelEn: string;
  descDe: string;
  descEn: string;
}[] = [
  {
    key: 'sortCategoriesAscending',
    labelDe: 'Kategorien A–Z sortieren',
    labelEn: 'Sort categories A–Z',
    descDe: 'Zeigt Kategorien alphabetisch in Formularen und auf der Kategorien-Seite.',
    descEn: 'Show categories in alphabetical order on entry forms and the categories page.',
  },
  {
    key: 'compactAccountsMode',
    labelDe: 'Kompakte Kontokarten',
    labelEn: 'Compact account cards',
    descDe: 'Zeigt Konten in einem dichteren Raster ohne Monats-Aufschlüsselung.',
    descEn: 'Render accounts in a denser grid without monthly breakdown lines.',
  },
  {
    key: 'compactCategoriesMode',
    labelDe: 'Kompakte Kategoriekarten',
    labelEn: 'Compact category cards',
    descDe: 'Kompakteres Layout für die Kategorien-Übersicht.',
    descEn: 'Use a more condensed layout for the Categories page.',
  },
  {
    key: 'showTitleSuggestions',
    labelDe: 'Titel-Vorschläge aus Verlauf',
    labelEn: 'Previous title suggestions',
    descDe: 'Schlägt beim Buchen passende Titel aus deiner lokalen Historie vor.',
    descEn: 'Suggest matching titles from your local history while adding transactions.',
  },
  {
    key: 'showCategorySearchBar',
    labelDe: 'Suchleiste bei Kategorien',
    labelEn: 'Search within categories',
    descDe: 'Zeigt eine Live-Suche auf der Kategorien-Seite an.',
    descEn: 'Show a live search input on the Categories screen.',
  },
  {
    key: 'hideTotalBalance',
    labelDe: 'Gesamtsaldo bei Konten ausblenden',
    labelEn: 'Hide account total balance',
    descDe: 'Blendet die kombinierte Gesamtsumme im Konten-Header aus.',
    descEn: 'Hide the combined balance line in the Accounts page header.',
  },
  {
    key: 'showDecimalNumber',
    labelDe: 'Nachkommastellen anzeigen',
    labelEn: 'Show decimal digits',
    descDe: 'Zeigt Cent-/Rappen-Beträge in formatierten Währungswerten an.',
    descEn: 'Display cents/decimals in formatted currency amounts.',
  },
  {
    key: 'showAccountColorsInTransactions',
    labelDe: 'Farbige Kontonamen in Buchungen',
    labelEn: 'Colorful account labels',
    descDe: 'Färbt den Kontonamen in Transaktionslisten in der jeweiligen Kontofarbe ein.',
    descEn: 'Tint account names using each account’s chosen color in transaction lists.',
  },
];

export const SettingsView: React.FC<SettingsViewProps> = ({ onOpenOnboarding }) => {
  const {
    data,
    updateSettings,
    updateFeatures,
    replaceAllData,
    isDemoMode,
    enterDemoMode,
    exitDemoMode,
    enableLocalEncryption,
    disableLocalEncryption,
    updatePin,
    removePin,
    clearAllData,
    notify,
  } = useWallet();
  const { t, lang } = useT();
  const isDe = lang === 'de';

  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);
  const [vaultPinConfirm, setVaultPinConfirm] = useState('');
  const [togglingVault, setTogglingVault] = useState(false);
  const [webauthnSupported, setWebauthnSupported] = useState(false);
  const [enrollingBio, setEnrollingBio] = useState(false);
  const [supportUrlDraft, setSupportUrlDraft] = useState(data.settings.supportUrl ?? '');
  const [ocrStatus, setOcrStatus] = useState<OcrCacheStatus | null>(null);
  const [prewarmingOcr, setPrewarmingOcr] = useState(false);
  const [ocrPrewarmPct, setOcrPrewarmPct] = useState(0);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSupportUrlDraft(data.settings.supportUrl ?? '');
  }, [data.settings.supportUrl]);

  useEffect(() => {
    isWebAuthnPlatformAvailable().then(setWebauthnSupported).catch(() => setWebauthnSupported(false));
    getOcrCacheStatus().then(setOcrStatus).catch(() => {});
  }, []);

  const handlePrewarmOcr = async () => {
    setPrewarmingOcr(true);
    setOcrPrewarmPct(0);
    try {
      await prewarmLocalReceiptOcr((pct) => setOcrPrewarmPct(pct));
      const updated = await getOcrCacheStatus();
      setOcrStatus(updated);
      notify(
        isDe
          ? 'Offline-OCR Sprachmodell (DE/EN) ist jetzt dauerhaft im Cache'
          : 'Offline OCR language model (DE/EN) cached successfully',
        'success'
      );
    } catch {
      notify(
        isDe
          ? 'Sprachmodell konnte nicht geladen werden (Internetverbindung prüfen)'
          : 'Could not download OCR model (check your connection)',
        'error'
      );
    } finally {
      setPrewarmingOcr(false);
    }
  };

  const hasPin = Boolean(data.settings.pinHash && data.settings.pinSalt);
  const hasBiometrics = Boolean(data.settings.webauthnCredentialId);
  const localEncrypted = Boolean(data.settings.localEncryptionEnabled);

  const handleSetPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newPin.replace(/\D/g, '');
    if (cleaned.length < 4 || cleaned.length > 8) {
      notify(isDe ? 'PIN muss 4 bis 8 Ziffern lang sein' : 'PIN must be 4 to 8 digits', 'error');
      return;
    }
    if (hasPin && currentPin.replace(/\D/g, '').length < 4) {
      notify(isDe ? 'Bitte aktuellen PIN zur Bestätigung eingeben' : 'Please enter your current PIN to confirm', 'error');
      return;
    }
    setSavingPin(true);
    try {
      const ok = await updatePin(cleaned, hasPin ? currentPin : undefined);
      if (ok) {
        setNewPin('');
        setCurrentPin('');
      }
    } finally {
      setSavingPin(false);
    }
  };

  const handleRemovePin = async () => {
    await removePin();
    setCurrentPin('');
    setNewPin('');
  };

  const handleEnrollBiometrics = async () => {
    if (!hasPin) {
      notify(isDe ? 'Bitte zuerst einen PIN festlegen' : 'Please set a PIN first', 'error');
      return;
    }
    setEnrollingBio(true);
    try {
      const res = await registerBiometricCredential(navigator.platform || 'This Device');
      updateSettings({
        webauthnCredentialId: res.credentialId,
        webauthnLabel: res.label,
      });
      notify(
        isDe
          ? 'Biometrie / Passkey für dieses Gerät eingerichtet'
          : 'Biometrics / Passkey enrolled for this device',
        'success'
      );
    } catch {
      notify(
        isDe
          ? 'Biometrie-Einrichtung abgebrochen oder nicht unterstützt'
          : 'Biometric setup cancelled or unsupported',
        'error'
      );
    } finally {
      setEnrollingBio(false);
    }
  };

  const handleRemoveBiometrics = () => {
    updateSettings({ webauthnCredentialId: undefined, webauthnLabel: undefined });
    notify(isDe ? 'Biometrie-Anmeldung entfernt' : 'Biometric unlock removed', 'info');
  };

  const handleEnableLocalEncryption = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = vaultPinConfirm.replace(/\D/g, '');
    if (cleaned.length < 4) {
      notify(isDe ? 'Bitte deinen aktuellen PIN eingeben' : 'Enter your current PIN to confirm', 'error');
      return;
    }
    setTogglingVault(true);
    try {
      const ok = await enableLocalEncryption(cleaned);
      if (ok) setVaultPinConfirm('');
    } finally {
      setTogglingVault(false);
    }
  };

  const handleDisableLocalEncryption = async () => {
    setTogglingVault(true);
    try {
      await disableLocalEncryption();
    } finally {
      setTogglingVault(false);
    }
  };

  const handleSaveSupportUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = supportUrlDraft.trim();
    if (!trimmed) {
      updateSettings({ supportUrl: '' });
      notify(isDe ? 'Unterstützer-Link entfernt' : 'Support link cleared', 'info');
      return;
    }
    if (!isSafeHttpUrl(trimmed)) {
      notify(isDe ? 'Bitte eine gültige https:// URL eingeben' : 'Please enter a valid https:// or http:// URL', 'error');
      return;
    }
    updateSettings({ supportUrl: trimmed });
    notify(isDe ? 'Unterstützer-Link gespeichert' : 'Support link saved', 'success');
  };

  const handleExportCsv = () => {
    const csv = exportTransactionsToCsv(data.transactions, data.accounts, data.categories);
    downloadFile(csv, `ivy-libre-export-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8');
    notify(isDe ? `${data.transactions.length} Buchungen exportiert` : `Exported ${data.transactions.length} transactions`, 'success');
  };

  const handleExportBackup = () => {
    if (isDemoMode) {
      notify(
        isDe
          ? 'In der Demo-Sandbox deaktiviert — beende erst die Demo, um dein echtes Backup zu exportieren.'
          : 'Disabled in Demo Sandbox — exit Demo first to export your real backup.',
        'error'
      );
      return;
    }
    const {
      pinHash: _ph,
      pinSalt: _ps,
      pinAlgorithm: _pa,
      webauthnCredentialId: _wc,
      webauthnLabel: _wl,
      localEncryptionEnabled: _le,
      autoLockOnBlur: _ab,
      autoLockMinutes: _am,
      ...portableSettings
    } = data.settings;
    const sanitizedBackup: IvyWalletData = {
      ...data,
      settings: portableSettings,
    };
    downloadFile(
      JSON.stringify(sanitizedBackup, null, 2),
      `ivy-libre-backup-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json'
    );
    notify(isDe ? 'JSON-Backup heruntergeladen' : 'JSON backup downloaded', 'success');
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (isDemoMode) {
      notify(
        isDe ? 'Bitte erst die Demo-Sandbox beenden, bevor ein Backup importiert wird.' : 'Exit Demo Sandbox before importing a backup.',
        'error'
      );
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as IvyWalletData;
      if (!Array.isArray(parsed.accounts) || !Array.isArray(parsed.transactions)) {
        notify(isDe ? 'Ungültiges JSON-Backup-Format' : 'Invalid backup JSON format', 'error');
        return;
      }
      replaceAllData(parsed);
    } catch {
      notify(isDe ? 'Backup-Datei konnte nicht gelesen werden' : 'Could not parse backup file', 'error');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#09090A] dark:text-[#FAFAFC]">{t('settings_title')}</h1>
          <p className="text-xs text-[#74747A] mt-0.5">
            {isDe
              ? 'Darstellung, Datenschutz, lokale Verschlüsselung & Backups.'
              : 'Preferences, appearance, privacy controls, and local IndexedDB backup.'}
          </p>
        </div>
        <PWAInstallButton />
      </div>

      {/* Unified, Honest FOSS & Privacy Card */}
      <section className="surface-card rounded-xl border border-[#12B880]/30 bg-gradient-to-br from-[#12B880]/10 via-transparent to-transparent p-5 space-y-3">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#12B880] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">
              {isDe ? '100% Free & Open Source (FOSS) · Local-First' : '100% Free & Open Source (FOSS) · Local-First'}
            </h2>
            <p className="text-xs text-[#74747A] leading-relaxed">
              {localEncrypted
                ? isDe
                  ? 'Deine Finanzdaten werden lokal in deinem Browser (IndexedDB) AES-256-GCM verschlüsselt gespeichert. Kein Tracking, keine Telemetrie, keine Cloud-Server.'
                  : 'Your financial records are stored locally in your browser (IndexedDB) encrypted with AES-256-GCM. Zero tracking, zero telemetry, zero third-party cloud servers.'
                : isDe
                ? 'Deine Finanzdaten bleiben 100% lokal auf deinem Gerät (IndexedDB & localStorage). Optional kannst du unten eine lokale AES-256-GCM Tresor-Verschlüsselung aktivieren. Externe Anfragen laufen nur auf Klick (Wechselkurse oder dein E2EE WebDAV/Nextcloud-Sync).'
                : 'Your financial records stay 100% local on your device (IndexedDB & localStorage). You can optionally enable local AES-256-GCM vault encryption below. External requests only run when you explicitly sync EUR rates or push/pull your encrypted WebDAV/Nextcloud vault.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          {onOpenOnboarding && (
            <button
              type="button"
              onClick={onOpenOnboarding}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#12B880]/15 text-[#12B880] hover:bg-[#12B880]/25 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isDe ? 'Einrichtungs-Assistent starten' : 'Launch Setup Wizard'}
            </button>
          )}
          <button
            type="button"
            onClick={isDemoMode ? exitDemoMode : enterDemoMode}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#12B880]/40 text-[#09090A] dark:text-[#FAFAFC] hover:bg-[#12B880]/10 transition-colors"
          >
            <FlaskConical className="w-3.5 h-3.5 text-[#12B880]" />
            {isDemoMode
              ? isDe
                ? 'Demo-Sandbox beenden'
                : 'Exit Demo Sandbox'
              : isDe
              ? 'Demo-Sandbox testen'
              : 'Try Demo Sandbox'}
          </button>
        </div>
      </section>

      {/* General Settings */}
      <section className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">
          {isDe ? 'Allgemein' : 'General'}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">
              {isDe ? 'Wallet-Name' : 'Wallet Name'}
            </label>
            <input
              type="text"
              value={data.settings.name}
              onChange={(e) => updateSettings({ name: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">
              {isDe ? 'Basiswährung' : 'Base Currency'}
            </label>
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
              {isDe ? `Puffer-Ziel (${data.settings.currency})` : `Buffer Goal (${data.settings.currency})`}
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
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">
              {isDe ? 'Monatsbeginn / Gehaltstag (1–28)' : 'Start Day of Month (1–28)'}
            </label>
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
            <label className="block text-xs font-medium text-[#74747A] mb-2">
              {isDe ? 'Erscheinungsbild' : 'Appearance Theme'}
            </label>
            <div className="inline-flex flex-wrap rounded-lg bg-[#EBEBF0]/70 dark:bg-[#1C1C1F] p-1 gap-1 text-xs font-semibold">
              {([
                ['LIGHT', isDe ? 'Hell' : 'Light'],
                ['DARK', isDe ? 'Dunkel' : 'Dark'],
                ['AMOLED_DARK', 'AMOLED'],
                ['AUTO', isDe ? 'System' : 'System Auto'],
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

      {/* Security: PIN, WebAuthn Biometrics, Local AES-256-GCM Vault & Auto-Lock */}
      <section className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#5C3DF5]" />
            <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">
              {isDe ? 'Sicherheit, Biometrie & Lokale Verschlüsselung' : 'Security, Biometrics & Local Encryption'}
            </h2>
          </div>
          {hasPin && !isDemoMode && (
            <span className="text-[11px] font-semibold text-[#12B880]">
              {isDe ? 'PIN aktiv' : 'PIN active'}
            </span>
          )}
        </div>

        {isDemoMode ? (
          <div className="p-3.5 rounded-xl border border-[#F57A3D]/40 bg-[#F57A3D]/8 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <p className="text-[#74747A]">
              {isDe
                ? 'In der Demo-Sandbox sind PIN, Biometrie und lokale Tresor-Verschlüsselung pausiert, damit deine echten Sicherheitseinstellungen unberührt bleiben.'
                : 'PIN, biometrics, and local vault encryption are paused in Demo Sandbox so your real security settings remain untouched.'}
            </p>
            <button
              type="button"
              onClick={exitDemoMode}
              className="px-3 py-1.5 rounded-lg font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] whitespace-nowrap self-start sm:self-auto"
            >
              {isDe ? 'Demo beenden' : 'Exit Demo'}
            </button>
          </div>
        ) : (
          <>
        {/* PIN Setup */}
        <form onSubmit={handleSetPin} className="flex flex-wrap items-end gap-3">
          {hasPin && (
            <div className="flex-1 min-w-[160px]">
              <label className="block text-xs font-medium text-[#74747A] mb-1.5">
                {isDe ? 'Aktueller PIN' : 'Current PIN'}
              </label>
              <input
                type="password"
                inputMode="numeric"
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                placeholder="••••"
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono tracking-widest"
              />
            </div>
          )}
          <div className="flex-1 min-w-[180px]">
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">
              {hasPin
                ? isDe
                  ? 'Neuer PIN (4–8 Ziffern)'
                  : 'New PIN (4–8 digits)'
                : isDe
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
            disabled={savingPin || newPin.length < 4 || (hasPin && currentPin.length < 4)}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] disabled:opacity-40"
          >
            {hasPin ? (isDe ? 'PIN ändern' : 'Update PIN') : isDe ? 'PIN aktivieren' : 'Enable PIN'}
          </button>
          {hasPin && (
            <button
              type="button"
              onClick={handleRemovePin}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-[#F53D3D] border border-[#F53D3D]/30 hover:bg-[#F53D3D]/10"
            >
              {isDe ? 'PIN entfernen' : 'Remove PIN'}
            </button>
          )}
        </form>

        {/* Real WebAuthn Biometrics / Passkey */}
        {hasPin && (
          <div className="pt-3 border-t border-[#EBEBF0] dark:border-[#242428] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Fingerprint className="w-4 h-4 text-[#5C3DF5] mt-0.5 shrink-0" />
              <div className="text-xs">
                <p className="font-semibold text-[#09090A] dark:text-[#FAFAFC]">
                  {isDe ? 'Biometrie / Passkey (TouchID, FaceID, Windows Hello)' : 'Biometrics / Passkey (TouchID, FaceID, Windows Hello)'}
                </p>
                <p className="text-[#74747A]">
                  {hasBiometrics
                    ? isDe
                      ? `Aktiv auf diesem Gerät (${data.settings.webauthnLabel || 'WebAuthn'}).`
                      : `Active on this device (${data.settings.webauthnLabel || 'WebAuthn'}).`
                    : webauthnSupported
                    ? isDe
                      ? 'Schnelles Entsperren per Gerätesensor. Auf Geräten ohne Biometrie bleibt der PIN dein Fallback.'
                      : 'Fast unlock with your device sensor. Your PIN remains the fallback on devices without biometrics.'
                    : isDe
                    ? 'Kein Plattform-Sensor erkannt – dein PIN schützt die App zuverlässig auf jedem Gerät.'
                    : 'No platform biometric sensor detected — your PIN protects the app on every device.'}
                </p>
              </div>
            </div>
            <div className="shrink-0">
              {hasBiometrics ? (
                <button
                  type="button"
                  onClick={handleRemoveBiometrics}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#F53D3D] border border-[#F53D3D]/30 hover:bg-[#F53D3D]/10"
                >
                  {isDe ? 'Entfernen' : 'Remove'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!webauthnSupported || enrollingBio}
                  onClick={handleEnrollBiometrics}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold border border-[#5C3DF5]/40 text-[#5C3DF5] hover:bg-[#5C3DF5]/10 disabled:opacity-40 whitespace-nowrap"
                >
                  {enrollingBio
                    ? isDe
                      ? 'Warte auf Sensor…'
                      : 'Waiting for sensor…'
                    : isDe
                    ? 'Gerät registrieren'
                    : 'Enroll Device'}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Optional Local AES-256-GCM Vault Encryption */}
        {hasPin && !isDemoMode && (
          <div className="pt-3 border-t border-[#EBEBF0] dark:border-[#242428] space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <KeyRound className="w-4 h-4 text-[#12B880] mt-0.5 shrink-0" />
                <div className="text-xs">
                  <p className="font-semibold text-[#09090A] dark:text-[#FAFAFC]">
                    {isDe ? 'Lokale Tresor-Verschlüsselung (AES-256-GCM)' : 'Local Vault Encryption (AES-256-GCM)'}
                  </p>
                  <p className="text-[#74747A]">
                    {localEncrypted
                      ? isDe
                        ? 'Aktiv: Alle Daten liegen verschlüsselt in IndexedDB (kein Klartext im localStorage). Für maximalen Schutz empfiehlt sich eine 6–8-stellige PIN.'
                        : 'Active: All records are stored encrypted in IndexedDB (no plaintext in localStorage). A 6–8 digit PIN is recommended for strong protection.'
                      : isDe
                      ? 'Verschlüsselt deine lokalen Browser-Daten zusätzlich mit deinem PIN, damit kein Klartext in IndexedDB/localStorage liegt (Tipp: 6–8 Ziffern nutzen).'
                      : 'Encrypts your local browser storage with your PIN so no plaintext remains in localStorage or IndexedDB (6–8 digits recommended).'}
                  </p>
                </div>
              </div>
              {localEncrypted && (
                <button
                  type="button"
                  disabled={togglingVault}
                  onClick={handleDisableLocalEncryption}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] shrink-0"
                >
                  {isDe ? 'Deaktivieren' : 'Disable'}
                </button>
              )}
            </div>
            {!localEncrypted && (
              <form onSubmit={handleEnableLocalEncryption} className="flex flex-wrap items-center gap-2 pl-6">
                <input
                  type="password"
                  inputMode="numeric"
                  value={vaultPinConfirm}
                  onChange={(e) => setVaultPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  placeholder={isDe ? 'Aktuellen PIN bestätigen' : 'Confirm current PIN'}
                  className="w-48 px-3 py-1.5 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-xs font-mono"
                />
                <button
                  type="submit"
                  disabled={togglingVault || vaultPinConfirm.length < 4}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#12B880] text-white hover:bg-[#0C7A56] disabled:opacity-40"
                >
                  {isDe ? 'Tresor verschlüsseln' : 'Encrypt Local Vault'}
                </button>
              </form>
            )}
          </div>
        )}

        {/* Auto-Blur & Inactivity Auto-Lock */}
        <div className="pt-3 border-t border-[#EBEBF0] dark:border-[#242428] space-y-3">
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-[#09090A] dark:text-[#FAFAFC]">
                {isDe ? 'Auto-Blur & Sperre beim Tab-Wechsel' : 'Auto-blur & lock when switching tabs'}
              </p>
              <p className="text-xs text-[#74747A]">
                {isDe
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

          {hasPin && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium text-[#09090A] dark:text-[#FAFAFC]">
                  {isDe ? 'Automatische Sperre bei Inaktivität' : 'Auto-lock on inactivity'}
                </p>
                <p className="text-xs text-[#74747A]">
                  {isDe
                    ? 'Sperrt das Wallet automatisch nach einer festgelegten Ruhezeit.'
                    : 'Automatically locks your wallet after idle time.'}
                </p>
              </div>
              <select
                value={data.settings.autoLockMinutes ?? 0}
                onChange={(e) => updateSettings({ autoLockMinutes: Number(e.target.value) })}
                className="px-3 py-1.5 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-xs font-semibold"
              >
                <option value={0}>{isDe ? 'Aus' : 'Off'}</option>
                <option value={5}>{isDe ? 'Nach 5 Minuten' : 'After 5 minutes'}</option>
                <option value={15}>{isDe ? 'Nach 15 Minuten' : 'After 15 minutes'}</option>
                <option value={30}>{isDe ? 'Nach 30 Minuten' : 'After 30 minutes'}</option>
              </select>
            </div>
          )}
        </div>
          </>
        )}
      </section>

      {/* Feature Flags */}
      <section className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5">
        <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC] mb-3">
          {isDe ? 'Oberflächen-Optionen' : 'Interface Features'}
        </h2>
        <div className="divide-y divide-[#EBEBF0] dark:divide-[#242428]">
          {FEATURE_META.map((item) => (
            <label key={item.key} className="flex items-center justify-between gap-4 py-3 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-[#09090A] dark:text-[#FAFAFC]">
                  {isDe ? item.labelDe : item.labelEn}
                </p>
                <p className="text-xs text-[#74747A]">{isDe ? item.descDe : item.descEn}</p>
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

      {/* Offline Receipt Scanner & QR Status */}
      <section className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ScanLine className="w-4 h-4 text-[#12B880]" />
            <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">
              {isDe ? 'Offline-Belegscanner & QR-Cache' : 'Offline Receipt Scanner & QR Cache'}
            </h2>
          </div>
          <span
            className={`text-[11px] font-semibold ${
              ocrStatus?.ocrModelCached ? 'text-[#12B880]' : 'text-[#74747A]'
            }`}
          >
            {ocrStatus?.ocrModelCached
              ? isDe
                ? 'Voll offline bereit'
                : 'Fully offline ready'
              : isDe
              ? 'QR bereit · OCR online abrufbar'
              : 'QR ready · OCR uncached'}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-[#FAFAFC] dark:bg-[#09090A] border border-[#EBEBF0] dark:border-[#242428] flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#12B880] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[#09090A] dark:text-[#FAFAFC]">
                {isDe ? 'GiroCode (EPC-QR) & Swiss QR-Bill' : 'GiroCode (EPC-QR) & Swiss QR-Bill'}
              </p>
              <p className="text-[#74747A] mt-0.5">
                {isDe
                  ? 'Fest in die App integriert — funktioniert immer zu 100 % offline.'
                  : 'Bundled locally with the app — always works 100% offline.'}
              </p>
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[#FAFAFC] dark:bg-[#09090A] border border-[#EBEBF0] dark:border-[#242428] flex items-start gap-2">
            <CheckCircle2
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                ocrStatus?.ocrModelCached ? 'text-[#12B880]' : 'text-[#74747A]'
              }`}
            />
            <div>
              <p className="font-semibold text-[#09090A] dark:text-[#FAFAFC]">
                {isDe ? 'Beleg-Texterkennung (Tesseract DE+EN)' : 'Receipt Text OCR (Tesseract DE+EN)'}
              </p>
              <p className="text-[#74747A] mt-0.5">
                {ocrStatus?.ocrModelCached
                  ? isDe
                    ? 'Sprachmodell ist lokal im PWA-Cache gespeichert (funktioniert auch im Flugmodus).'
                    : 'Language model is cached locally in your PWA storage (works offline).'
                  : isDe
                  ? 'Einmaliges Vorabladen (~10 MB) speichert die Texterkennung dauerhaft offline.'
                  : 'Pre-downloading (~10 MB) stores receipt OCR locally for offline use.'}
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={prewarmingOcr}
            onClick={() => void handlePrewarmOcr()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] disabled:opacity-50"
          >
            <CloudDownload className="w-3.5 h-3.5" />
            {prewarmingOcr
              ? isDe
                ? `Lade OCR-Modell… ${ocrPrewarmPct}%`
                : `Downloading OCR model… ${ocrPrewarmPct}%`
              : ocrStatus?.ocrModelCached
              ? isDe
                ? 'Offline-OCR-Cache aktualisieren / prüfen'
                : 'Refresh / Verify Offline OCR Cache'
              : isDe
              ? 'Offline-OCR (DE/EN) jetzt vorab laden'
              : 'Pre-download Offline OCR (DE/EN)'}
          </button>
        </div>
      </section>

      {/* Import / Export / Backup */}
      <section className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">
          {isDe ? 'Datenportabilität & Backup' : 'Data Portability & Backup'}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={handleExportCsv}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F]"
          >
            <Download className="w-4 h-4" />
            {isDe ? 'Buchungen exportieren (CSV)' : 'Export Transactions (CSV)'}
          </button>
          <button
            type="button"
            onClick={() => setCsvModalOpen(true)}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F]"
          >
            <Upload className="w-4 h-4" />
            {isDe ? 'Bank-CSV importieren (ING, DKB, N26…)' : 'Import Bank CSV (ING, DKB, N26…)'}
          </button>
          <button
            type="button"
            disabled={isDemoMode}
            onClick={handleExportBackup}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F] disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Download className="w-4 h-4" />
            {isDe ? 'Komplett-Backup herunterladen (JSON)' : 'Download Full Backup (JSON)'}
          </button>
          <button
            type="button"
            disabled={isDemoMode}
            onClick={() => jsonInputRef.current?.click()}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F] disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Upload className="w-4 h-4" />
            {isDe ? 'Backup wiederherstellen (JSON)' : 'Restore Backup (JSON)'}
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
              {isDe ? 'Einrichtungs-Assistent' : 'Setup Wizard'}
            </button>
          )}
          <button
            type="button"
            onClick={isDemoMode ? exitDemoMode : enterDemoMode}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] text-[#09090A] dark:text-[#FAFAFC] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F]"
          >
            <FlaskConical className="w-3.5 h-3.5 text-[#5C3DF5]" />
            {isDemoMode
              ? isDe
                ? 'Demo-Sandbox beenden'
                : 'Exit Demo Sandbox'
              : isDe
              ? 'Demo-Sandbox testen'
              : 'Try Demo Sandbox'}
          </button>
          {!isDemoMode && (
            <button
              type="button"
              onClick={clearAllData}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-[#F53D3D] border border-[#F53D3D]/30 hover:bg-[#F53D3D]/10"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {isDe ? 'Alle lokalen Daten löschen' : 'Clear All Local Data'}
            </button>
          )}
        </div>
      </section>

      {/* Buy Me a Coffee / Supporter Link */}
      <section className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Coffee className="w-4 h-4 text-[#F57A3D]" />
          <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">
            {isDe ? 'Buy Me a Coffee / Unterstützer-Link' : 'Buy Me a Coffee / Support Link'}
          </h2>
        </div>
        <p className="text-xs text-[#74747A]">
          {isDe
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
            {isDe ? 'Speichern' : 'Save'}
          </button>
          {data.settings.supportUrl && (
            <button
              type="button"
              onClick={() => {
                setSupportUrlDraft('');
                updateSettings({ supportUrl: '' });
              }}
              className="px-3 py-2 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC]"
            >
              {isDe ? 'Entfernen' : 'Clear'}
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

      <BankCsvImportModal open={csvModalOpen} onClose={() => setCsvModalOpen(false)} />
    </div>
  );
};
