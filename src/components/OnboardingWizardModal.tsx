import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  FlaskConical,
  Sparkles,
  Upload,
  Wallet,
} from 'lucide-react';
import { COMMON_CURRENCIES, type Account, type IvyWalletData, type Transaction } from '../types';
import { useWallet } from '../store/useWalletStore';
import { Modal } from './Modal';
import { useT } from '../i18n/translations';
import { generateId } from '../utils/math';

interface OnboardingWizardModalProps {
  open: boolean;
  onClose: () => void;
  onOpenCsvImport?: () => void;
}

interface InitialAccountPreset {
  id: string;
  name: string;
  hint?: string;
  enabled: boolean;
  balance: string;
  currency: string;
  color: string;
  icon: string;
}

type DachRegion = 'DE' | 'AT' | 'CH' | 'GLOBAL';

const REGION_PRESETS: Record<
  DachRegion,
  {
    name: string;
    currency: string;
    buffer: string;
    accounts: { id: string; name: string; hint: string; enabled: boolean; color: string; icon: string }[];
  }
> = {
  AT: {
    name: 'Mein Haushaltsbuch (Österreich)',
    currency: 'EUR',
    buffer: '3000',
    accounts: [
      { id: 'acc-main', name: 'Girokonto', hint: 'z. B. Erste Bank (George), Raiffeisen, Bank Austria', enabled: true, color: '#5C3DF5', icon: 'landmark' },
      { id: 'acc-savings', name: 'Tagesgeld / Notgroschen', hint: 'Verzinstes Sparkonto', enabled: true, color: '#3193F5', icon: 'piggy-bank' },
      { id: 'acc-cash', name: 'Bargeld', hint: 'Geldbörse / Portemonnaie', enabled: true, color: '#12B880', icon: 'banknote' },
      { id: 'acc-card', name: 'Kreditkarte', hint: 'Visa / Mastercard', enabled: false, color: '#F57A3D', icon: 'credit-card' },
    ],
  },
  CH: {
    name: 'Mein Haushaltsbuch (Schweiz)',
    currency: 'CHF',
    buffer: '4000',
    accounts: [
      { id: 'acc-main', name: 'Privatkonto', hint: 'z. B. PostFinance, UBS, ZKB, Neon, Yuh', enabled: true, color: '#5C3DF5', icon: 'landmark' },
      { id: 'acc-savings', name: 'Sparkonto', hint: 'Notgroschen / Rücklagen', enabled: true, color: '#3193F5', icon: 'piggy-bank' },
      { id: 'acc-pillar', name: 'Säule 3a (Vorsorge)', hint: 'Gebundenes Vorsorgekonto (z. B. VIAC, Finpension)', enabled: true, color: '#12B880', icon: 'shield' },
      { id: 'acc-cash', name: 'Bargeld (CHF)', hint: 'Portemonnaie', enabled: true, color: '#F5D018', icon: 'banknote' },
    ],
  },
  DE: {
    name: 'Mein Haushaltsbuch (Deutschland)',
    currency: 'EUR',
    buffer: '3000',
    accounts: [
      { id: 'acc-main', name: 'Girokonto', hint: 'z. B. ING, DKB, Sparkasse, N26', enabled: true, color: '#5C3DF5', icon: 'landmark' },
      { id: 'acc-savings', name: 'Tagesgeld / Notgroschen', hint: 'Tagesgeldkonto / Rücklagen', enabled: true, color: '#3193F5', icon: 'piggy-bank' },
      { id: 'acc-cash', name: 'Bargeld', hint: 'Geldbörse', enabled: true, color: '#12B880', icon: 'banknote' },
      { id: 'acc-depot', name: 'Depot / Sparplan', hint: 'ETF-Sparplan / Trade Republic, Scalable', enabled: false, color: '#F57A3D', icon: 'trending-up' },
    ],
  },
  GLOBAL: {
    name: 'My Personal Wallet',
    currency: 'USD',
    buffer: '3000',
    accounts: [
      { id: 'acc-main', name: 'Main Checking', hint: 'Primary bank account', enabled: true, color: '#5C3DF5', icon: 'landmark' },
      { id: 'acc-savings', name: 'Emergency Savings', hint: 'High-yield savings pot', enabled: true, color: '#3193F5', icon: 'piggy-bank' },
      { id: 'acc-cash', name: 'Cash Wallet', hint: 'Physical cash on hand', enabled: true, color: '#12B880', icon: 'banknote' },
      { id: 'acc-card', name: 'Credit Card', hint: 'Credit line', enabled: false, color: '#F57A3D', icon: 'credit-card' },
    ],
  },
};

export const OnboardingWizardModal: React.FC<OnboardingWizardModalProps> = ({
  open,
  onClose,
  onOpenCsvImport,
}) => {
  const { data, replaceAllData, updateSettings, isDemoMode, enterDemoMode, exitDemoMode, notify } = useWallet();
  const { lang } = useT();
  const isDe = lang === 'de';

  const defaultRegion: DachRegion = isDe
    ? typeof navigator !== 'undefined' && navigator.language.toLowerCase().includes('at')
      ? 'AT'
      : typeof navigator !== 'undefined' && navigator.language.toLowerCase().includes('ch')
      ? 'CH'
      : 'DE'
    : 'GLOBAL';

  const [step, setStep] = useState<'CHOICE' | 'CUSTOM_SETUP'>('CHOICE');
  const [selectedRegion, setSelectedRegion] = useState<DachRegion>(defaultRegion);
  const [walletName, setWalletName] = useState(REGION_PRESETS[defaultRegion].name);
  const [baseCurrency, setBaseCurrency] = useState(REGION_PRESETS[defaultRegion].currency);
  const [bufferGoal, setBufferGoal] = useState(REGION_PRESETS[defaultRegion].buffer);

  const [presets, setPresets] = useState<InitialAccountPreset[]>(() =>
    REGION_PRESETS[defaultRegion].accounts.map((a) => ({
      ...a,
      balance: '',
      currency: REGION_PRESETS[defaultRegion].currency,
    }))
  );

  // Always reset to CHOICE step whenever wizard reopens
  useEffect(() => {
    if (open) {
      setStep('CHOICE');
    }
  }, [open]);

  const applyRegion = (r: DachRegion) => {
    setSelectedRegion(r);
    const reg = REGION_PRESETS[r];
    setWalletName(reg.name);
    setBaseCurrency(reg.currency);
    setBufferGoal(reg.buffer);
    setPresets(
      reg.accounts.map((a) => ({
        ...a,
        balance: '',
        currency: reg.currency,
      }))
    );
  };

  const handleCurrencyChange = (newCurr: string) => {
    setBaseCurrency(newCurr);
    setPresets((prev) => prev.map((p) => ({ ...p, currency: newCurr })));
  };

  const handleStartDemoSandbox = () => {
    updateSettings({ onboardingDismissed: true });
    enterDemoMode();
    onClose();
  };

  const handleCompleteCustomSetup = () => {
    if (isDemoMode) {
      notify(isDe ? 'Bitte erst die Demo-Sandbox beenden.' : 'Exit Demo Sandbox first.', 'error');
      return;
    }
    const activePresets = presets.filter((p) => p.enabled && p.name.trim());
    if (activePresets.length === 0) {
      notify(isDe ? 'Mindestens ein Konto aktivieren' : 'Enable at least one account', 'error');
      return;
    }

    const nowIso = new Date().toISOString();
    const hasExistingData = data.accounts.length > 0 || data.transactions.length > 0;
    const existingAccountNames = new Set(data.accounts.map((a) => a.name.toLowerCase()));

    const newAccounts: Account[] = [];
    const newTransactions: Transaction[] = [];

    for (let idx = 0; idx < activePresets.length; idx++) {
      const p = activePresets[idx];
      if (hasExistingData && existingAccountNames.has(p.name.trim().toLowerCase())) {
        continue;
      }
      const newAccId = hasExistingData ? generateId() : p.id;
      newAccounts.push({
        id: newAccId,
        name: p.name.trim(),
        currency: p.currency,
        color: p.color,
        icon: p.icon,
        includeInBalance: true,
        orderNum: data.accounts.length + newAccounts.length,
      });

      const num = parseFloat(p.balance);
      if (Number.isFinite(num) && num !== 0) {
        newTransactions.push({
          id: generateId(),
          type: num > 0 ? 'INCOME' : 'EXPENSE',
          accountId: newAccId,
          amount: Math.abs(num),
          title: isDe ? 'Startguthaben' : 'Opening Balance',
          dateTime: nowIso,
        });
      }
    }

    const bufNum = Math.max(0, parseFloat(bufferGoal) || 0);

    // Non-destructive: preserve existing records when wizard is launched later from Settings!
    const mergedData: IvyWalletData = {
      ...data,
      version: 3,
      updatedAt: nowIso,
      accounts: hasExistingData ? [...data.accounts, ...newAccounts] : newAccounts,
      transactions: hasExistingData ? [...newTransactions, ...data.transactions] : newTransactions,
      settings: {
        ...data.settings,
        name: walletName.trim() || REGION_PRESETS[selectedRegion].name,
        currency: baseCurrency,
        bufferAmount: bufNum,
        onboardingDismissed: true,
      },
    };

    replaceAllData(mergedData);
    notify(
      isDe
        ? `Bereit! ${newAccounts.length} Konto/Konten eingerichtet.`
        : `Ready! ${newAccounts.length} account(s) configured.`,
      'success'
    );
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        updateSettings({ onboardingDismissed: true });
        onClose();
      }}
      title={isDe ? 'Einrichtungs-Assistent (DE / AT / CH)' : 'Setup Wizard (DE / AT / CH)'}
      maxWidth="max-w-xl"
    >
      {isDemoMode ? (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-[#F57A3D]/10 border border-[#F57A3D]/30 text-xs space-y-2">
            <p className="font-bold text-sm text-[#09090A] dark:text-[#FAFAFC]">
              {isDe ? 'Demo-Sandbox ist aktuell aktiv' : 'Demo Sandbox is currently active'}
            </p>
            <p className="text-[#74747A]">
              {isDe
                ? 'Um deine echten Konten einzurichten oder eine Bank-CSV zu importieren, beende zuerst den Demo-Modus.'
                : 'Exit Demo Sandbox first before configuring your real accounts or importing bank CSVs.'}
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-[#74747A]"
            >
              {isDe ? 'Schließen' : 'Close'}
            </button>
            <button
              type="button"
              onClick={() => {
                exitDemoMode();
                setStep('CHOICE');
              }}
              className="px-4 py-2 rounded-lg text-xs font-bold bg-[#5C3DF5] text-white hover:bg-[#4D33CC]"
            >
              {isDe ? 'Demo beenden & Starten' : 'Exit Demo & Continue'}
            </button>
          </div>
        </div>
      ) : step === 'CHOICE' ? (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-[#5C3DF5]/10 border border-[#5C3DF5]/20 flex items-start gap-3">
            <Sparkles className="w-5 h-5 text-[#5C3DF5] shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <p className="font-bold text-sm text-[#09090A] dark:text-[#FAFAFC]">
                {isDe ? 'Willkommen bei Ivy Libre!' : 'Welcome to Ivy Libre!'}
              </p>
              <p className="text-[#74747A]">
                {isDe
                  ? 'Optimiert für Deutschland, Österreich und die Schweiz – 100 % werbefrei, offline-fähig und lokal in deinem Browser.'
                  : 'Zero tracking, zero ads, offline-first and tailored for DACH. How would you like to start?'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3">
            <button
              type="button"
              onClick={() => setStep('CUSTOM_SETUP')}
              className="w-full p-4 rounded-xl border border-[#5C3DF5] bg-white dark:bg-[#141416] hover:bg-[#5C3DF5]/5 transition-all text-left flex items-start gap-3.5 group"
            >
              <div className="w-9 h-9 rounded-lg bg-[#5C3DF5] text-white flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC] group-hover:text-[#5C3DF5] flex items-center justify-between">
                  <span>{isDe ? 'Eigene Konten sauber einrichten (DE / AT / CH)' : 'Set up your own clean accounts'}</span>
                  <ArrowRight className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity" />
                </p>
                <p className="text-xs text-[#74747A] mt-1">
                  {isDe
                    ? 'Wähle deine Region (Deutschland, Österreich oder Schweiz) und lege deine Konten & Startguthaben an.'
                    : 'Select your region (Germany, Austria, Switzerland) and configure your real accounts & balances.'}
                </p>
              </div>
            </button>

            {onOpenCsvImport && (
              <button
                type="button"
                onClick={() => {
                  updateSettings({ onboardingDismissed: true });
                  onClose();
                  onOpenCsvImport();
                }}
                className="w-full p-4 rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] hover:border-[#12B880] hover:bg-[#12B880]/5 transition-all text-left flex items-start gap-3.5 group"
              >
                <div className="w-9 h-9 rounded-lg bg-[#12B880]/15 text-[#12B880] flex items-center justify-center shrink-0">
                  <Upload className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC] group-hover:text-[#12B880] flex items-center justify-between">
                    <span>{isDe ? 'Bank-CSV direkt importieren' : 'Import bank CSV directly'}</span>
                    <ArrowRight className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </p>
                  <p className="text-xs text-[#74747A] mt-1">
                    {isDe
                      ? 'Erste Bank (George), Raiffeisen ELBA, PostFinance, UBS, ING, DKB, Sparkasse, N26, Revolut uvm.'
                      : 'Supports Erste Bank (George), Raiffeisen, PostFinance, UBS, ING, DKB, Sparkasse, N26, Revolut...'}
                  </p>
                </div>
              </button>
            )}

            <button
              type="button"
              onClick={handleStartDemoSandbox}
              className="w-full p-4 rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] hover:border-[#F57A3D] hover:bg-[#F57A3D]/5 transition-all text-left flex items-start gap-3.5 group"
            >
              <div className="w-9 h-9 rounded-lg bg-[#F57A3D]/15 text-[#F57A3D] flex items-center justify-center shrink-0">
                <FlaskConical className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC] group-hover:text-[#F57A3D] flex items-center justify-between">
                  <span>{isDe ? 'Demo-Sandbox mit realistischen Beispieldaten testen' : 'Explore Sandbox Demo Mode with sample data'}</span>
                  <ArrowRight className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity" />
                </p>
                <p className="text-xs text-[#74747A] mt-1">
                  {isDe
                    ? 'Teste alle Charts, Budgets, Rollover, Simulator & WG-Splits mit vorgefüllten DACH-Beispieldaten – jederzeit mit 1 Klick beendbar, ohne echte Daten zu berühren.'
                    : 'Explore charts, budgets, rollovers, simulator & WG splits with realistic DACH sample entries. Exit anytime without touching your own data.'}
                </p>
              </div>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {data.transactions.length > 0 && (
            <div className="p-3 rounded-lg bg-[#12B880]/10 border border-[#12B880]/25 text-xs text-[#12B880] font-medium">
              {isDe
                ? 'Deine bestehenden Konten und Buchungen bleiben erhalten – neue ausgewählte Konten werden einfach ergänzt.'
                : 'Your existing accounts and transactions stay safe — newly selected accounts will simply be added.'}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1.5">
              {isDe ? 'Region & Vorlage wählen' : 'Select Region & Template'}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-semibold">
              {[
                { id: 'AT' as DachRegion, label: '🇦🇹 Österreich', sub: 'EUR' },
                { id: 'DE' as DachRegion, label: '🇩🇪 Deutschland', sub: 'EUR' },
                { id: 'CH' as DachRegion, label: '🇨🇭 Schweiz', sub: 'CHF' },
                { id: 'GLOBAL' as DachRegion, label: '🌍 Global', sub: 'USD' },
              ].map((r) => {
                const active = selectedRegion === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => applyRegion(r.id)}
                    className={`py-2 px-2.5 rounded-lg border text-center transition-all ${
                      active
                        ? 'border-[#5C3DF5] bg-[#5C3DF5]/10 text-[#5C3DF5] font-bold shadow-xs'
                        : 'border-[#EBEBF0] dark:border-[#242428] text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC]'
                    }`}
                  >
                    <div>{r.label}</div>
                    <div className="text-[10px] opacity-75 font-mono">{r.sub}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1">
                {isDe ? 'Name des Wallets' : 'Wallet Name'}
              </label>
              <input
                type="text"
                value={walletName}
                onChange={(e) => setWalletName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#74747A] mb-1">
                {isDe ? 'Basiswährung' : 'Base Currency'}
              </label>
              <select
                value={baseCurrency}
                onChange={(e) => handleCurrencyChange(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-semibold"
              >
                {COMMON_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-2">
              {isDe ? 'Deine Konten & Startguthaben' : 'Your Accounts & Current Balances'}
            </label>
            <div className="space-y-2">
              {presets.map((preset, idx) => (
                <div
                  key={preset.id}
                  className={`p-3 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    preset.enabled
                      ? 'border-[#5C3DF5]/30 bg-[#5C3DF5]/5 dark:bg-[#5C3DF5]/10'
                      : 'border-[#EBEBF0] dark:border-[#242428] opacity-60'
                  }`}
                >
                  <label className="flex items-start gap-2.5 cursor-pointer min-w-[200px]">
                    <input
                      type="checkbox"
                      checked={preset.enabled}
                      onChange={(e) =>
                        setPresets((prev) =>
                          prev.map((p, i) => (i === idx ? { ...p, enabled: e.target.checked } : p))
                        )
                      }
                      className="w-4 h-4 mt-0.5 accent-[#5C3DF5]"
                    />
                    <div>
                      <span className="text-xs font-bold text-[#09090A] dark:text-[#FAFAFC] block">{preset.name}</span>
                      {preset.hint && <span className="text-[10px] text-[#74747A] block">{preset.hint}</span>}
                    </div>
                  </label>

                  {preset.enabled && (
                    <div className="flex items-center gap-2 flex-1 sm:justify-end">
                      <input
                        type="number"
                        step="any"
                        placeholder="0.00"
                        value={preset.balance}
                        onChange={(e) =>
                          setPresets((prev) =>
                            prev.map((p, i) => (i === idx ? { ...p, balance: e.target.value } : p))
                          )
                        }
                        className="w-32 px-2.5 py-1.5 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-white dark:bg-[#09090A] text-xs font-mono tabular-nums text-right"
                      />
                      <span className="text-xs font-mono font-bold text-[#74747A]">{baseCurrency}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#74747A] mb-1">
              {isDe ? `Notgroschen- / Pufferziel (${baseCurrency})` : `Emergency Buffer Goal (${baseCurrency})`}
            </label>
            <input
              type="number"
              min="0"
              step="500"
              value={bufferGoal}
              onChange={(e) => setBufferGoal(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-[#FAFAFC] dark:bg-[#09090A] text-sm font-mono tabular-nums"
            />
          </div>

          <div className="pt-2 flex items-center justify-between gap-3 border-t border-[#EBEBF0] dark:border-[#242428]">
            <button
              type="button"
              onClick={() => setStep('CHOICE')}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC]"
            >
              {isDe ? 'Zurück' : 'Back'}
            </button>
            <button
              type="button"
              onClick={handleCompleteCustomSetup}
              className="px-5 py-2.5 rounded-lg text-xs font-bold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] flex items-center gap-2 shadow-xs"
            >
              <Check className="w-4 h-4" />
              {isDe ? 'Konten jetzt übernehmen' : 'Apply Accounts'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};
