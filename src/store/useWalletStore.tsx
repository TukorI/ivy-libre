import React, { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import type {
  Account,
  AppSettings,
  Budget,
  Category,
  CategoryRule,
  ExchangeRate,
  FeatureFlags,
  IvyWalletData,
  Loan,
  LoanRecord,
  PlannedPaymentRule,
  SavingGoal,
  TimePeriod,
  Transaction,
} from '../types';
import { createDemoData, createSeedData } from '../data/seed';
import { advanceDate, generateId, getInitialActivePeriod, isTransactionInPeriod } from '../utils/math';
import { applyRulesToTransactions } from '../utils/rules';
import { mergeWalletData } from '../utils/webdav';
import { decryptVault, encryptVault } from '../utils/crypto';
import { hashPin, sanitizeTransactionAttachments, verifyPin } from '../utils/pin';
import {
  clearEncryptedVaultFromIndexedDb,
  clearPlaintextWalletFromIndexedDb,
  readEncryptedVaultFromIndexedDb,
  readWalletFromIndexedDb,
  writeEncryptedVaultToIndexedDb,
  writeWalletToIndexedDb,
} from '../utils/db';

const STORAGE_KEY = 'ivy-libre-wallet-data-v1';
const VAULT_META_KEY = 'ivy-libre-vault-meta-v1';

const EUR_API_URLS = [
  'https://currency-api.pages.dev/v1/currencies/eur.json',
  'https://currency-api.pages.dev/v1/currencies/eur.min.json',
  'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/eur.min.json',
];

export interface EncryptedLocalMeta {
  encrypted: true;
  pinHash: string;
  pinSalt: string;
  pinAlgorithm?: 'pbkdf2-sha256' | 'sha256';
  webauthnCredentialId?: string;
  webauthnLabel?: string;
  autoLockOnBlur?: boolean;
  autoLockMinutes?: number;
  theme?: AppSettings['theme'];
  language?: 'en' | 'de';
}

function readEncryptedMeta(): EncryptedLocalMeta | null {
  try {
    const raw = localStorage.getItem(VAULT_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<EncryptedLocalMeta>;
    if (parsed.encrypted && parsed.pinHash && parsed.pinSalt) {
      return parsed as EncryptedLocalMeta;
    }
  } catch {
    // ignore malformed meta
  }
  return null;
}

function normalizeWalletData(parsed: Partial<IvyWalletData>): IvyWalletData {
  const seed = createSeedData();
  const rawSupportUrl = typeof parsed.settings?.supportUrl === 'string' ? parsed.settings.supportUrl.trim() : '';
  const safeSupportUrl = /^https?:\/\/.+/i.test(rawSupportUrl) ? rawSupportUrl : '';
  const rawStartDay = Number(parsed.settings?.startDayOfMonth ?? seed.settings.startDayOfMonth);
  const clampedStartDay = Number.isFinite(rawStartDay) ? Math.min(28, Math.max(1, Math.round(rawStartDay))) : 1;
  const rawBuffer = Number(parsed.settings?.bufferAmount ?? seed.settings.bufferAmount);
  const safeBuffer = Number.isFinite(rawBuffer) ? Math.max(0, rawBuffer) : seed.settings.bufferAmount;

  return {
    version: parsed.version ?? 3,
    updatedAt: parsed.updatedAt,
    accounts: Array.isArray(parsed.accounts) ? parsed.accounts : seed.accounts,
    categories: Array.isArray(parsed.categories) ? parsed.categories : seed.categories,
    transactions: Array.isArray(parsed.transactions)
      ? parsed.transactions.map((t) => ({
          ...t,
          amount: Math.max(0, Number(t.amount) || 0),
          toAmount: t.toAmount !== undefined ? Math.max(0, Number(t.toAmount) || 0) : undefined,
          attachments: sanitizeTransactionAttachments(t.attachments),
        }))
      : seed.transactions,
    budgets: Array.isArray(parsed.budgets)
      ? parsed.budgets.map((b) => ({ ...b, amount: Math.max(0, Number(b.amount) || 0) }))
      : [],
    savingGoals: Array.isArray(parsed.savingGoals)
      ? parsed.savingGoals.map((g) => ({
          ...g,
          targetAmount: Math.max(0, Number(g.targetAmount) || 0),
          savedAmount: Math.max(0, Number(g.savedAmount) || 0),
        }))
      : seed.savingGoals,
    categoryRules: Array.isArray(parsed.categoryRules) ? parsed.categoryRules : seed.categoryRules,
    loans: Array.isArray(parsed.loans)
      ? parsed.loans.map((l) => ({ ...l, amount: Math.max(0, Number(l.amount) || 0) }))
      : [],
    loanRecords: Array.isArray(parsed.loanRecords)
      ? parsed.loanRecords.map((r) => ({ ...r, amount: Math.max(0, Number(r.amount) || 0) }))
      : [],
    plannedPaymentRules: Array.isArray(parsed.plannedPaymentRules)
      ? parsed.plannedPaymentRules.map((p) => ({ ...p, amount: Math.max(0, Number(p.amount) || 0) }))
      : [],
    exchangeRates: Array.isArray(parsed.exchangeRates) ? parsed.exchangeRates : seed.exchangeRates,
    settings: {
      ...seed.settings,
      ...(parsed.settings ?? {}),
      language: parsed.settings?.language ?? seed.settings.language,
      startDayOfMonth: clampedStartDay,
      bufferAmount: safeBuffer,
      webdav: {
        url: parsed.settings?.webdav?.url ?? '',
        username: parsed.settings?.webdav?.username ?? '',
        filename: parsed.settings?.webdav?.filename ?? 'ivy-libre-vault.ivye2ee',
        lastSyncAt: parsed.settings?.webdav?.lastSyncAt,
      },
      supportUrl: safeSupportUrl,
    },
    features: { ...seed.features, ...(parsed.features ?? {}) },
  };
}

function loadInitialData(): { data: IvyWalletData; hadLocalStorage: boolean; encryptedMeta: EncryptedLocalMeta | null } {
  const meta = readEncryptedMeta();
  if (meta) {
    const shell = createSeedData();
    shell.settings = {
      ...shell.settings,
      pinHash: meta.pinHash,
      pinSalt: meta.pinSalt,
      pinAlgorithm: meta.pinAlgorithm,
      webauthnCredentialId: meta.webauthnCredentialId,
      webauthnLabel: meta.webauthnLabel,
      autoLockOnBlur: meta.autoLockOnBlur ?? false,
      autoLockMinutes: meta.autoLockMinutes ?? 0,
      theme: meta.theme ?? shell.settings.theme,
      language: meta.language ?? shell.settings.language,
      localEncryptionEnabled: true,
      onboardingDismissed: true,
    };
    return { data: shell, hadLocalStorage: false, encryptedMeta: meta };
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<IvyWalletData>;
      if (parsed && Array.isArray(parsed.accounts) && Array.isArray(parsed.transactions)) {
        return { data: normalizeWalletData(parsed), hadLocalStorage: true, encryptedMeta: null };
      }
    }
  } catch {
    // Fallback to clean seed data if storage is unreadable
  }
  return { data: createSeedData(), hadLocalStorage: false, encryptedMeta: null };
}

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'error';
  action?: ToastAction;
}

interface WalletStateBundle {
  data: IvyWalletData;
  undoStack: IvyWalletData[];
}

interface WalletContextValue {
  data: IvyWalletData;
  period: TimePeriod;
  setPeriod: React.Dispatch<React.SetStateAction<TimePeriod>>;
  shiftPeriod: (delta: number) => void;
  periodTransactions: Transaction[];
  toasts: ToastMessage[];
  hasUnsyncedChanges: boolean;
  canUndo: boolean;
  undoLastChange: () => void;
  notify: (text: string, tone?: 'info' | 'success' | 'error', action?: ToastAction) => void;
  dismissToast: (id: string) => void;

  // Demo Sandbox Mode (non-destructive)
  isDemoMode: boolean;
  enterDemoMode: () => void;
  exitDemoMode: () => void;

  // Local AES-256-GCM Vault Encryption & PIN
  isLocalVaultLocked: boolean;
  unlockEncryptedLocalVault: (pin: string) => Promise<boolean>;
  enableLocalEncryption: (pin: string) => Promise<boolean>;
  disableLocalEncryption: () => Promise<void>;
  updatePin: (newPin: string, currentPin?: string) => Promise<boolean>;
  removePin: () => Promise<void>;

  // Transactions
  upsertTransaction: (trn: Omit<Transaction, 'id'> & { id?: string }) => void;
  deleteTransaction: (id: string) => void;
  bulkDeleteTransactions: (ids: string[]) => void;
  bulkCategorizeTransactions: (ids: string[], categoryId?: string) => void;
  bulkImportTransactions: (
    transactions: Transaction[],
    newAccounts: Account[],
    newCategories: Category[]
  ) => void;

  // Accounts
  upsertAccount: (acc: Omit<Account, 'id' | 'orderNum'> & { id?: string; orderNum?: number }) => void;
  deleteAccount: (id: string) => void;

  // Categories & Rules
  upsertCategory: (cat: Omit<Category, 'id' | 'orderNum'> & { id?: string; orderNum?: number }) => void;
  deleteCategory: (id: string) => void;
  upsertCategoryRule: (rule: Omit<CategoryRule, 'id'> & { id?: string }) => void;
  deleteCategoryRule: (id: string) => void;
  applyRulesToUncategorized: () => number;

  // Budgets
  upsertBudget: (budget: Omit<Budget, 'id' | 'orderId'> & { id?: string; orderId?: number }) => void;
  deleteBudget: (id: string) => void;

  // Saving Goals
  upsertSavingGoal: (goal: Omit<SavingGoal, 'id' | 'orderNum'> & { id?: string; orderNum?: number }) => void;
  adjustSavingGoalAmount: (id: string, delta: number) => void;
  deleteSavingGoal: (id: string) => void;

  // Loans & Records
  upsertLoan: (loan: Omit<Loan, 'id' | 'orderNum'> & { id?: string; orderNum?: number }) => void;
  deleteLoan: (id: string) => void;
  addLoanRecord: (record: Omit<LoanRecord, 'id'>, createLinkedTransaction?: boolean) => void;
  deleteLoanRecord: (id: string) => void;

  // Planned payments
  upsertPlannedRule: (rule: Omit<PlannedPaymentRule, 'id'> & { id?: string }) => void;
  deletePlannedRule: (id: string) => void;
  payPlannedRule: (ruleId: string) => void;
  skipPlannedRule: (ruleId: string) => void;

  // Exchange rates
  upsertExchangeRate: (rate: ExchangeRate) => void;
  deleteExchangeRate: (baseCurrency: string, currency: string) => void;
  syncExchangeRates: () => Promise<boolean>;

  // Settings & Features
  updateSettings: (patch: Partial<AppSettings>) => void;
  updateFeatures: (patch: Partial<FeatureFlags>) => void;

  // Backup, Sync & Reset
  replaceAllData: (next: IvyWalletData) => void;
  mergeRemoteData: (remote: IvyWalletData) => void;
  clearAllData: () => void;
}

const WalletContext = createContext<WalletContextValue | null>(null);

export const WalletProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialLoad = useMemo(() => loadInitialData(), []);
  const [bundle, setBundle] = useState<WalletStateBundle>({
    data: initialLoad.data,
    undoStack: [],
  });
  const data = bundle.data;
  const undoStack = bundle.undoStack;

  const [isDemoMode, setIsDemoMode] = useState(false);
  const realDataSnapshotRef = useRef<IvyWalletData | null>(null);

  const [isLocalVaultLocked, setIsLocalVaultLocked] = useState<boolean>(Boolean(initialLoad.encryptedMeta));
  const localPassphraseRef = useRef<string | null>(null);
  const vaultPersistSeqRef = useRef(0);

  const [hydratedIdb, setHydratedIdb] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [period, setPeriod] = useState<TimePeriod>(() =>
    getInitialActivePeriod(initialLoad.data.settings.startDayOfMonth)
  );

  // Hydrate from IndexedDB on startup (only if strictly newer OR localStorage was unavailable)
  useEffect(() => {
    if (initialLoad.encryptedMeta) {
      setHydratedIdb(true);
      return;
    }
    let active = true;
    readWalletFromIndexedDb().then((stored) => {
      if (!active) return;
      if (stored && Array.isArray(stored.accounts) && Array.isArray(stored.transactions)) {
        const normalized = normalizeWalletData(stored);
        setBundle((prev) => {
          const prevTs = prev.data.updatedAt ? new Date(prev.data.updatedAt).getTime() : 0;
          const idbTs = normalized.updatedAt ? new Date(normalized.updatedAt).getTime() : 0;
          const shouldUseIdb = !initialLoad.hadLocalStorage || idbTs > prevTs;
          return shouldUseIdb ? { ...prev, data: normalized } : prev;
        });
      }
      setHydratedIdb(true);
    });
    return () => {
      active = false;
    };
  }, [initialLoad.encryptedMeta, initialLoad.hadLocalStorage]);

  // Persist changes to IndexedDB + localStorage (strictly serialized to prevent stale async overwrites)
  useEffect(() => {
    if (!hydratedIdb || isDemoMode || isLocalVaultLocked) return;

    const seq = ++vaultPersistSeqRef.current;

    if (data.settings.localEncryptionEnabled && localPassphraseRef.current && data.settings.pinHash && data.settings.pinSalt) {
      const passphrase = localPassphraseRef.current;
      const meta: EncryptedLocalMeta = {
        encrypted: true,
        pinHash: data.settings.pinHash,
        pinSalt: data.settings.pinSalt,
        pinAlgorithm: data.settings.pinAlgorithm,
        webauthnCredentialId: data.settings.webauthnCredentialId,
        webauthnLabel: data.settings.webauthnLabel,
        autoLockOnBlur: data.settings.autoLockOnBlur,
        autoLockMinutes: data.settings.autoLockMinutes,
        theme: data.settings.theme,
        language: data.settings.language,
      };
      try {
        localStorage.setItem(VAULT_META_KEY, JSON.stringify(meta));
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore quota errors
      }
      void encryptVault(data, passphrase).then(async (vault) => {
        if (seq !== vaultPersistSeqRef.current) return;
        await writeEncryptedVaultToIndexedDb(vault);
        if (seq !== vaultPersistSeqRef.current) return;
        await clearPlaintextWalletFromIndexedDb();
      });
      return;
    }

    void writeWalletToIndexedDb(data).then(() => {
      if (seq !== vaultPersistSeqRef.current) return;
    });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      localStorage.removeItem(VAULT_META_KEY);
    } catch {
      // IndexedDB handles large payloads when localStorage quota is full
    }
  }, [data, hydratedIdb, isDemoMode, isLocalVaultLocked]);

  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const mode = data.settings.theme;
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      const isDark = mode === 'DARK' || mode === 'AMOLED_DARK' || (mode === 'AUTO' && prefersDark);
      const isAmoled = mode === 'AMOLED_DARK';
      root.classList.toggle('dark', isDark);
      root.classList.toggle('amoled', isAmoled);
    };
    apply();
    if (data.settings.theme === 'AUTO' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
  }, [data.settings.theme]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((text: string, tone: 'info' | 'success' | 'error' = 'info', action?: ToastAction) => {
    const id = generateId();
    setToasts((prev) => [...prev.slice(-3), { id, text, tone, action }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, action ? 6500 : 3400);
  }, []);

  const isDe = data.settings.language === 'de';
  const undoLabel = isDe ? 'Rückgängig' : 'Undo';

  // StrictMode-safe atomic undo + state update (preserves security/encryption state so Undo never disables vault encryption!)
  const undoLastChange = useCallback(() => {
    setBundle((prev) => {
      if (prev.undoStack.length === 0) return prev;
      const snapshot = prev.undoStack[prev.undoStack.length - 1];
      const curSec = prev.data.settings;
      return {
        data: {
          ...snapshot,
          updatedAt: new Date().toISOString(),
          settings: {
            ...snapshot.settings,
            pinHash: curSec.pinHash,
            pinSalt: curSec.pinSalt,
            pinAlgorithm: curSec.pinAlgorithm,
            webauthnCredentialId: curSec.webauthnCredentialId,
            webauthnLabel: curSec.webauthnLabel,
            autoLockOnBlur: curSec.autoLockOnBlur,
            autoLockMinutes: curSec.autoLockMinutes,
            localEncryptionEnabled: curSec.localEncryptionEnabled,
          },
        },
        undoStack: prev.undoStack.slice(0, -1),
      };
    });
    notify(isDe ? 'Änderung rückgängig gemacht' : 'Change undone', 'info');
  }, [isDe, notify]);

  const applyWithUndo = useCallback((updater: (prev: IvyWalletData) => IvyWalletData) => {
    setBundle((prev) => {
      const next = updater(prev.data);
      return {
        data: { ...next, updatedAt: new Date().toISOString() },
        undoStack: [...prev.undoStack.slice(-9), prev.data],
      };
    });
  }, []);

  const updateDataTimestamped = useCallback((updater: (prev: IvyWalletData) => IvyWalletData) => {
    setBundle((prev) => ({
      ...prev,
      data: { ...updater(prev.data), updatedAt: new Date().toISOString() },
    }));
  }, []);

  const enterDemoMode = useCallback(() => {
    if (isDemoMode) return;
    realDataSnapshotRef.current = data;
    setIsDemoMode(true);
    setBundle({ data: createDemoData(), undoStack: [] });
    notify(
      data.settings.language === 'de'
        ? 'Demo-Sandbox gestartet (deine echten Daten bleiben unberührt)'
        : 'Sandbox Demo Mode enabled (your real data is untouched)',
      'info'
    );
  }, [data, isDemoMode, notify]);

  const exitDemoMode = useCallback(() => {
    if (!isDemoMode) return;
    const restored = realDataSnapshotRef.current ?? loadInitialData().data;
    realDataSnapshotRef.current = null;
    setIsDemoMode(false);
    setBundle({ data: restored, undoStack: [] });
    notify(
      restored.settings.language === 'de' ? 'Demo beendet — zurück zu deinen echten Daten' : 'Demo exited — restored your wallet',
      'success'
    );
  }, [isDemoMode, notify]);

  const unlockEncryptedLocalVault = useCallback(async (pin: string): Promise<boolean> => {
    const meta = readEncryptedMeta();
    if (!meta) {
      setIsLocalVaultLocked(false);
      return true;
    }
    const valid = await verifyPin(pin, meta.pinHash, meta.pinSalt, meta.pinAlgorithm);
    if (!valid) return false;

    const vault = await readEncryptedVaultFromIndexedDb();
    if (!vault) {
      localPassphraseRef.current = pin;
      setIsLocalVaultLocked(false);
      return true;
    }
    try {
      const decrypted = await decryptVault(vault, pin);
      const normalized = normalizeWalletData(decrypted.data);

      // Transparently upgrade legacy SHA-256 PIN metadata to PBKDF2-HMAC-SHA256
      if (meta.pinAlgorithm !== 'pbkdf2-sha256') {
        const upgraded = await hashPin(pin);
        normalized.settings = {
          ...normalized.settings,
          pinHash: upgraded.hash,
          pinSalt: upgraded.salt,
          pinAlgorithm: upgraded.algorithm,
          localEncryptionEnabled: true,
        };
      }

      localPassphraseRef.current = pin;
      setBundle({ data: normalized, undoStack: [] });
      setIsLocalVaultLocked(false);
      return true;
    } catch {
      return false;
    }
  }, []);

  const enableLocalEncryption = useCallback(
    async (pin: string): Promise<boolean> => {
      if (isDemoMode) {
        notify(
          isDe ? 'Bitte erst die Demo-Sandbox beenden.' : 'Exit Demo Sandbox first.',
          'error'
        );
        return false;
      }
      if (!data.settings.pinHash || !data.settings.pinSalt) return false;
      const valid = await verifyPin(pin, data.settings.pinHash, data.settings.pinSalt, data.settings.pinAlgorithm);
      if (!valid) return false;

      vaultPersistSeqRef.current += 1;
      localPassphraseRef.current = pin;
      const nextData: IvyWalletData = {
        ...data,
        updatedAt: new Date().toISOString(),
        settings: { ...data.settings, localEncryptionEnabled: true },
      };
      const vault = await encryptVault(nextData, pin);
      await writeEncryptedVaultToIndexedDb(vault);
      await clearPlaintextWalletFromIndexedDb();

      const meta: EncryptedLocalMeta = {
        encrypted: true,
        pinHash: data.settings.pinHash,
        pinSalt: data.settings.pinSalt,
        pinAlgorithm: data.settings.pinAlgorithm,
        webauthnCredentialId: data.settings.webauthnCredentialId,
        webauthnLabel: data.settings.webauthnLabel,
        autoLockOnBlur: data.settings.autoLockOnBlur,
        autoLockMinutes: data.settings.autoLockMinutes,
        theme: data.settings.theme,
        language: data.settings.language,
      };
      try {
        localStorage.setItem(VAULT_META_KEY, JSON.stringify(meta));
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore
      }
      setBundle({ data: nextData, undoStack: [] });
      notify(
        data.settings.language === 'de'
          ? 'Lokale AES-256-GCM Verschlüsselung aktiviert'
          : 'Local AES-256-GCM vault encryption enabled',
        'success'
      );
      return true;
    },
    [data, isDe, isDemoMode, notify]
  );

  const disableLocalEncryption = useCallback(async () => {
    if (isDemoMode) return;
    vaultPersistSeqRef.current += 1;
    localPassphraseRef.current = null;
    await clearEncryptedVaultFromIndexedDb();
    try {
      localStorage.removeItem(VAULT_META_KEY);
    } catch {
      // ignore
    }
    setBundle((prev) => ({
      data: {
        ...prev.data,
        updatedAt: new Date().toISOString(),
        settings: { ...prev.data.settings, localEncryptionEnabled: false },
      },
      undoStack: [],
    }));
    notify(
      data.settings.language === 'de'
        ? 'Lokale Verschlüsselung deaktiviert'
        : 'Local vault encryption disabled',
      'info'
    );
  }, [data.settings.language, isDemoMode, notify]);

  const updatePin = useCallback(
    async (newPin: string, currentPin?: string): Promise<boolean> => {
      if (isDemoMode) {
        notify(
          isDe ? 'Bitte erst die Demo-Sandbox beenden, um die PIN zu ändern.' : 'Exit Demo Sandbox before changing PIN settings.',
          'error'
        );
        return false;
      }
      const cleaned = newPin.replace(/\D/g, '');
      if (cleaned.length < 4 || cleaned.length > 8) {
        notify(isDe ? 'PIN muss 4 bis 8 Ziffern lang sein' : 'PIN must be 4 to 8 digits', 'error');
        return false;
      }

      const hadPin = Boolean(data.settings.pinHash && data.settings.pinSalt);
      if (hadPin && data.settings.pinHash && data.settings.pinSalt) {
        const curCleaned = (currentPin ?? '').replace(/\D/g, '');
        if (!curCleaned) {
          notify(isDe ? 'Bitte aktuellen PIN zur Bestätigung eingeben' : 'Please enter your current PIN to confirm', 'error');
          return false;
        }
        const ok = await verifyPin(curCleaned, data.settings.pinHash, data.settings.pinSalt, data.settings.pinAlgorithm);
        if (!ok) {
          notify(isDe ? 'Aktueller PIN ist falsch' : 'Current PIN is incorrect', 'error');
          return false;
        }
      }

      const { hash, salt, algorithm } = await hashPin(cleaned);
      const nextSettings: AppSettings = {
        ...data.settings,
        pinHash: hash,
        pinSalt: salt,
        pinAlgorithm: algorithm,
      };
      const nextData: IvyWalletData = {
        ...data,
        updatedAt: new Date().toISOString(),
        settings: nextSettings,
      };

      if (data.settings.localEncryptionEnabled) {
        vaultPersistSeqRef.current += 1;
        localPassphraseRef.current = cleaned;
        const vault = await encryptVault(nextData, cleaned);
        await writeEncryptedVaultToIndexedDb(vault);
        await clearPlaintextWalletFromIndexedDb();
        const meta: EncryptedLocalMeta = {
          encrypted: true,
          pinHash: hash,
          pinSalt: salt,
          pinAlgorithm: algorithm,
          webauthnCredentialId: nextSettings.webauthnCredentialId,
          webauthnLabel: nextSettings.webauthnLabel,
          autoLockOnBlur: nextSettings.autoLockOnBlur,
          autoLockMinutes: nextSettings.autoLockMinutes,
          theme: nextSettings.theme,
          language: nextSettings.language,
        };
        try {
          localStorage.setItem(VAULT_META_KEY, JSON.stringify(meta));
          localStorage.removeItem(STORAGE_KEY);
        } catch {
          // ignore
        }
      }

      setBundle((prev) => ({
        undoStack: [],
        data: {
          ...prev.data,
          updatedAt: nextData.updatedAt,
          settings: {
            ...prev.data.settings,
            pinHash: hash,
            pinSalt: salt,
            pinAlgorithm: algorithm,
          },
        },
      }));
      notify(
        hadPin
          ? isDe
            ? 'PIN & lokaler Tresor aktualisiert'
            : 'PIN & local vault updated'
          : isDe
          ? 'Lokaler PIN-Schutz aktiviert'
          : 'Local PIN protection enabled',
        'success'
      );
      return true;
    },
    [data, isDe, isDemoMode, notify]
  );

  const removePin = useCallback(async () => {
    if (isDemoMode) {
      notify(isDe ? 'Bitte erst die Demo-Sandbox beenden.' : 'Exit Demo Sandbox first.', 'error');
      return;
    }
    if (data.settings.localEncryptionEnabled) {
      vaultPersistSeqRef.current += 1;
      localPassphraseRef.current = null;
      await clearEncryptedVaultFromIndexedDb();
      try {
        localStorage.removeItem(VAULT_META_KEY);
      } catch {
        // ignore
      }
    }
    setBundle((prev) => ({
      undoStack: [],
      data: {
        ...prev.data,
        updatedAt: new Date().toISOString(),
        settings: {
          ...prev.data.settings,
          pinHash: undefined,
          pinSalt: undefined,
          pinAlgorithm: undefined,
          webauthnCredentialId: undefined,
          webauthnLabel: undefined,
          autoLockOnBlur: false,
          autoLockMinutes: 0,
          localEncryptionEnabled: false,
        },
      },
    }));
    notify(isDe ? 'Lokale PIN-Sperre entfernt' : 'Local PIN lock removed', 'info');
  }, [data.settings.localEncryptionEnabled, isDe, isDemoMode, notify]);

  const hasUnsyncedChanges = useMemo(() => {
    if (isDemoMode || !data.updatedAt) return false;
    const lastSync = data.settings.webdav?.lastSyncAt;
    if (!lastSync) return true;
    return new Date(data.updatedAt).getTime() > new Date(lastSync).getTime() + 1500;
  }, [data.updatedAt, data.settings.webdav?.lastSyncAt, isDemoMode]);

  const shiftPeriod = useCallback((delta: number) => {
    setPeriod((prev) => {
      if (prev.mode === 'all') return prev;
      if (prev.mode === 'year') return { ...prev, year: prev.year + delta };
      const d = new Date(prev.year, prev.month + delta, 1);
      return { ...prev, month: d.getMonth(), year: d.getFullYear() };
    });
  }, []);

  const periodTransactions = useMemo(
    () =>
      data.transactions
        .filter((t) => isTransactionInPeriod(t, period, data.settings.startDayOfMonth))
        .sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime()),
    [data.transactions, period, data.settings.startDayOfMonth]
  );

  // Transactions (including automatic WG/Household Shared Split synchronization with Loans!)
  const upsertTransaction = useCallback(
    (trn: Omit<Transaction, 'id'> & { id?: string }) => {
      const id = trn.id ?? generateId();
      applyWithUndo((prev) => {
        let nextLoans = prev.loans;
        let nextLoanRecords = prev.loanRecords;
        let nextTrn: Transaction = {
          ...trn,
          id,
          amount: Math.max(0, Number(trn.amount) || 0),
          toAmount: trn.toAmount !== undefined ? Math.max(0, Number(trn.toAmount) || 0) : undefined,
          categoryId: trn.type === 'TRANSFER' ? undefined : trn.categoryId,
          splits: trn.type === 'TRANSFER' ? undefined : trn.splits,
          attachments: sanitizeTransactionAttachments(trn.attachments),
        };

        const existingTx = prev.transactions.find((t) => t.id === id);
        const oldLoanRecordId = existingTx?.sharedSplit?.loanRecordId;
        const oldLoanId = existingTx?.sharedSplit?.loanId;

        // Sync WG / Household shared split with a matching LEND loan
        if (nextTrn.type === 'EXPENSE' && nextTrn.sharedSplit && nextTrn.sharedSplit.partnerName.trim() && nextTrn.sharedSplit.partnerAmount > 0) {
          const partner = nextTrn.sharedSplit.partnerName.trim();
          const loanName = `WG / ${partner}`;
          let targetLoan = nextLoans.find(
            (l) => l.type === 'LEND' && l.name.toLowerCase() === loanName.toLowerCase()
          );

          if (!targetLoan) {
            targetLoan = {
              id: generateId(),
              name: loanName,
              amount: 0,
              type: 'LEND',
              color: '#5C3DF5',
              icon: 'users',
              orderNum: nextLoans.length,
              accountId: nextTrn.accountId,
              note: isDe ? 'Automatisch geteilte Haushaltsausgaben' : 'Auto-tracked shared household expenses',
              dateTime: nextTrn.dateTime,
            };
            nextLoans = [...nextLoans, targetLoan];
          }

          const partnerSwitched = Boolean(oldLoanId && targetLoan.id !== oldLoanId);
          if (partnerSwitched && oldLoanRecordId) {
            nextLoanRecords = nextLoanRecords.filter((r) => r.id !== oldLoanRecordId);
          }

          const recordId =
            !partnerSwitched && nextTrn.sharedSplit.loanRecordId
              ? nextTrn.sharedSplit.loanRecordId
              : generateId();
          const newRecord: LoanRecord = {
            id: recordId,
            loanId: targetLoan.id,
            amount: nextTrn.sharedSplit.partnerAmount,
            note: `${nextTrn.title || (isDe ? 'Geteilte Ausgabe' : 'Shared expense')} (${nextTrn.sharedSplit.partnerSharePct}%)`,
            dateTime: nextTrn.dateTime,
            interest: false,
            accountId: nextTrn.accountId,
            loanRecordType: 'INCREASE',
          };

          const existingRecIdx = nextLoanRecords.findIndex((r) => r.id === recordId);
          nextLoanRecords =
            existingRecIdx >= 0
              ? nextLoanRecords.map((r) => (r.id === recordId ? newRecord : r))
              : [newRecord, ...nextLoanRecords];

          nextTrn = {
            ...nextTrn,
            sharedSplit: {
              ...nextTrn.sharedSplit,
              loanId: targetLoan.id,
              loanRecordId: recordId,
            },
          };
        } else {
          // WG split was disabled or transaction changed away from EXPENSE -> clean up stale loan record
          if (oldLoanRecordId) {
            nextLoanRecords = nextLoanRecords.filter((r) => r.id !== oldLoanRecordId);
          }
          nextTrn = {
            ...nextTrn,
            sharedSplit: undefined,
          };
        }

        const exists = prev.transactions.some((t) => t.id === id);
        return {
          ...prev,
          loans: nextLoans,
          loanRecords: nextLoanRecords,
          transactions: exists
            ? prev.transactions.map((t) => (t.id === id ? nextTrn : t))
            : [nextTrn, ...prev.transactions],
        };
      });
      notify(
        trn.id
          ? isDe
            ? 'Buchung aktualisiert'
            : 'Transaction updated'
          : isDe
          ? 'Buchung gespeichert'
          : 'Transaction added',
        'success',
        { label: undoLabel, onClick: undoLastChange }
      );
    },
    [applyWithUndo, isDe, notify, undoLabel, undoLastChange]
  );

  const deleteTransaction = useCallback(
    (id: string) => {
      applyWithUndo((prev) => {
        const target = prev.transactions.find((t) => t.id === id);
        const linkedLoanRecId = target?.sharedSplit?.loanRecordId;
        return {
          ...prev,
          transactions: prev.transactions.filter((t) => t.id !== id),
          loanRecords: linkedLoanRecId ? prev.loanRecords.filter((r) => r.id !== linkedLoanRecId) : prev.loanRecords,
        };
      });
      notify(isDe ? 'Buchung gelöscht' : 'Transaction deleted', 'info', { label: undoLabel, onClick: undoLastChange });
    },
    [applyWithUndo, isDe, notify, undoLabel, undoLastChange]
  );

  const bulkDeleteTransactions = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const set = new Set(ids);
      applyWithUndo((prev) => {
        const removedRecIds = new Set(
          prev.transactions
            .filter((t) => set.has(t.id) && t.sharedSplit?.loanRecordId)
            .map((t) => t.sharedSplit!.loanRecordId!)
        );
        return {
          ...prev,
          transactions: prev.transactions.filter((t) => !set.has(t.id)),
          loanRecords: removedRecIds.size > 0 ? prev.loanRecords.filter((r) => !removedRecIds.has(r.id)) : prev.loanRecords,
        };
      });
      notify(
        isDe ? `${ids.length} Buchungen gelöscht` : `Deleted ${ids.length} transactions`,
        'info',
        { label: undoLabel, onClick: undoLastChange }
      );
    },
    [applyWithUndo, isDe, notify, undoLabel, undoLastChange]
  );

  const bulkCategorizeTransactions = useCallback(
    (ids: string[], categoryId?: string) => {
      if (ids.length === 0) return;
      const set = new Set(ids);
      applyWithUndo((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          set.has(t.id) && t.type !== 'TRANSFER' ? { ...t, categoryId, splits: undefined } : t
        ),
      }));
      notify(
        isDe ? `Kategorie für ${ids.length} Buchungen geändert` : `Updated category on ${ids.length} transactions`,
        'success',
        { label: undoLabel, onClick: undoLastChange }
      );
    },
    [applyWithUndo, isDe, notify, undoLabel, undoLastChange]
  );

  const bulkImportTransactions = useCallback(
    (transactions: Transaction[], newAccounts: Account[], newCategories: Category[]) => {
      applyWithUndo((prev) => ({
        ...prev,
        accounts: [...prev.accounts, ...newAccounts],
        categories: [...prev.categories, ...newCategories],
        transactions: [...transactions, ...prev.transactions],
      }));
      notify(
        isDe ? `${transactions.length} Buchungen importiert` : `Imported ${transactions.length} transactions`,
        'success',
        { label: undoLabel, onClick: undoLastChange }
      );
    },
    [applyWithUndo, isDe, notify, undoLabel, undoLastChange]
  );

  // Accounts
  const upsertAccount = useCallback(
    (acc: Omit<Account, 'id' | 'orderNum'> & { id?: string; orderNum?: number }) => {
      updateDataTimestamped((prev) => {
        const id = acc.id ?? generateId();
        const exists = prev.accounts.some((a) => a.id === id);
        const nextAcc: Account = {
          ...acc,
          id,
          orderNum: acc.orderNum ?? prev.accounts.length,
        };
        return {
          ...prev,
          accounts: exists
            ? prev.accounts.map((a) => (a.id === id ? nextAcc : a))
            : [...prev.accounts, nextAcc],
        };
      });
      notify(acc.id ? (isDe ? 'Konto aktualisiert' : 'Account updated') : isDe ? 'Konto erstellt' : 'Account created', 'success');
    },
    [isDe, notify, updateDataTimestamped]
  );

  const deleteAccount = useCallback(
    (id: string) => {
      applyWithUndo((prev) => ({
        ...prev,
        accounts: prev.accounts.filter((a) => a.id !== id),
        transactions: prev.transactions.filter((t) => t.accountId !== id && t.toAccountId !== id),
        plannedPaymentRules: prev.plannedPaymentRules.filter((r) => r.accountId !== id),
        budgets: prev.budgets.flatMap((b) => {
          if (b.accountIds.length === 0) return [b];
          const remainingIds = b.accountIds.filter((aid) => aid !== id);
          return remainingIds.length > 0 ? [{ ...b, accountIds: remainingIds }] : [];
        }),
        savingGoals: prev.savingGoals.map((g) => (g.accountId === id ? { ...g, accountId: undefined } : g)),
        loans: prev.loans.map((l) => (l.accountId === id ? { ...l, accountId: undefined } : l)),
        loanRecords: prev.loanRecords.map((r) => (r.accountId === id ? { ...r, accountId: undefined } : r)),
      }));
      notify(isDe ? 'Konto gelöscht' : 'Account deleted', 'info', { label: undoLabel, onClick: undoLastChange });
    },
    [applyWithUndo, isDe, notify, undoLabel, undoLastChange]
  );

  // Categories & Rules
  const upsertCategory = useCallback(
    (cat: Omit<Category, 'id' | 'orderNum'> & { id?: string; orderNum?: number }) => {
      updateDataTimestamped((prev) => {
        const id = cat.id ?? generateId();
        const exists = prev.categories.some((c) => c.id === id);
        const nextCat: Category = {
          ...cat,
          id,
          orderNum: cat.orderNum ?? prev.categories.length,
        };
        return {
          ...prev,
          categories: exists
            ? prev.categories.map((c) => (c.id === id ? nextCat : c))
            : [...prev.categories, nextCat],
        };
      });
      notify(cat.id ? (isDe ? 'Kategorie aktualisiert' : 'Category updated') : isDe ? 'Kategorie erstellt' : 'Category created', 'success');
    },
    [isDe, notify, updateDataTimestamped]
  );

  const deleteCategory = useCallback(
    (id: string) => {
      applyWithUndo((prev) => ({
        ...prev,
        categories: prev.categories.filter((c) => c.id !== id),
        transactions: prev.transactions.map((t) => ({
          ...t,
          categoryId: t.categoryId === id ? undefined : t.categoryId,
          splits: t.splits
            ? t.splits.map((s) => (s.categoryId === id ? { ...s, categoryId: undefined } : s))
            : undefined,
        })),
        budgets: prev.budgets.flatMap((b) => {
          if (b.categoryIds.length === 0) return [b];
          const remainingIds = b.categoryIds.filter((cid) => cid !== id);
          return remainingIds.length > 0 ? [{ ...b, categoryIds: remainingIds }] : [];
        }),
        categoryRules: prev.categoryRules.filter((r) => r.categoryId !== id),
        plannedPaymentRules: prev.plannedPaymentRules.map((r) =>
          r.categoryId === id ? { ...r, categoryId: undefined } : r
        ),
      }));
      notify(isDe ? 'Kategorie gelöscht' : 'Category deleted', 'info', { label: undoLabel, onClick: undoLastChange });
    },
    [applyWithUndo, isDe, notify, undoLabel, undoLastChange]
  );

  const upsertCategoryRule = useCallback(
    (rule: Omit<CategoryRule, 'id'> & { id?: string }) => {
      updateDataTimestamped((prev) => {
        const id = rule.id ?? generateId();
        const exists = prev.categoryRules.some((r) => r.id === id);
        const nextRule: CategoryRule = { ...rule, id };
        return {
          ...prev,
          categoryRules: exists
            ? prev.categoryRules.map((r) => (r.id === id ? nextRule : r))
            : [nextRule, ...prev.categoryRules],
        };
      });
      notify(rule.id ? (isDe ? 'Regel aktualisiert' : 'Rule updated') : isDe ? 'Auto-Regel hinzugefügt' : 'Auto-category rule added', 'success');
    },
    [isDe, notify, updateDataTimestamped]
  );

  const deleteCategoryRule = useCallback(
    (id: string) => {
      updateDataTimestamped((prev) => ({
        ...prev,
        categoryRules: prev.categoryRules.filter((r) => r.id !== id),
      }));
      notify(isDe ? 'Regel gelöscht' : 'Rule deleted', 'info');
    },
    [isDe, notify, updateDataTimestamped]
  );

  // Fixed synchronous rule count (no React batching race!)
  const applyRulesToUncategorized = useCallback(() => {
    const res = applyRulesToTransactions(data.transactions, data.categoryRules);
    if (res.matchedCount > 0) {
      applyWithUndo((prev) => ({ ...prev, transactions: res.updated }));
      notify(
        isDe
          ? `${res.matchedCount} Buchungen automatisch kategorisiert`
          : `Auto-categorized ${res.matchedCount} transactions`,
        'success',
        { label: undoLabel, onClick: undoLastChange }
      );
    } else {
      notify(
        isDe ? 'Keine unkategorisierten Buchungen passten zu den Regeln' : 'No uncategorized transactions matched current rules',
        'info'
      );
    }
    return res.matchedCount;
  }, [applyWithUndo, data.categoryRules, data.transactions, isDe, notify, undoLabel, undoLastChange]);

  // Budgets
  const upsertBudget = useCallback(
    (budget: Omit<Budget, 'id' | 'orderId'> & { id?: string; orderId?: number }) => {
      updateDataTimestamped((prev) => {
        const id = budget.id ?? generateId();
        const exists = prev.budgets.some((b) => b.id === id);
        const nextBudget: Budget = {
          ...budget,
          id,
          orderId: budget.orderId ?? prev.budgets.length,
        };
        return {
          ...prev,
          budgets: exists
            ? prev.budgets.map((b) => (b.id === id ? nextBudget : b))
            : [...prev.budgets, nextBudget],
        };
      });
      notify(budget.id ? (isDe ? 'Budget aktualisiert' : 'Budget updated') : isDe ? 'Budget erstellt' : 'Budget created', 'success');
    },
    [isDe, notify, updateDataTimestamped]
  );

  const deleteBudget = useCallback(
    (id: string) => {
      applyWithUndo((prev) => ({
        ...prev,
        budgets: prev.budgets.filter((b) => b.id !== id),
      }));
      notify(isDe ? 'Budget gelöscht' : 'Budget deleted', 'info', { label: undoLabel, onClick: undoLastChange });
    },
    [applyWithUndo, isDe, notify, undoLabel, undoLastChange]
  );

  // Saving Goals
  const upsertSavingGoal = useCallback(
    (goal: Omit<SavingGoal, 'id' | 'orderNum'> & { id?: string; orderNum?: number }) => {
      updateDataTimestamped((prev) => {
        const id = goal.id ?? generateId();
        const exists = prev.savingGoals.some((g) => g.id === id);
        const nextGoal: SavingGoal = {
          ...goal,
          id,
          orderNum: goal.orderNum ?? prev.savingGoals.length,
        };
        return {
          ...prev,
          savingGoals: exists
            ? prev.savingGoals.map((g) => (g.id === id ? nextGoal : g))
            : [...prev.savingGoals, nextGoal],
        };
      });
      notify(goal.id ? (isDe ? 'Sparziel aktualisiert' : 'Saving goal updated') : isDe ? 'Sparziel erstellt' : 'Saving goal created', 'success');
    },
    [isDe, notify, updateDataTimestamped]
  );

  const adjustSavingGoalAmount = useCallback(
    (id: string, delta: number) => {
      applyWithUndo((prev) => ({
        ...prev,
        savingGoals: prev.savingGoals.map((g) =>
          g.id === id ? { ...g, savedAmount: Math.max(0, Math.round((g.savedAmount + delta) * 100) / 100) } : g
        ),
      }));
      notify(
        delta >= 0
          ? isDe
            ? 'Geld ins Sparziel eingezahlt'
            : 'Added funds to saving pot'
          : isDe
          ? 'Aus Sparziel entnommen'
          : 'Withdrew from saving pot',
        'success',
        { label: undoLabel, onClick: undoLastChange }
      );
    },
    [applyWithUndo, isDe, notify, undoLabel, undoLastChange]
  );

  const deleteSavingGoal = useCallback(
    (id: string) => {
      applyWithUndo((prev) => ({
        ...prev,
        savingGoals: prev.savingGoals.filter((g) => g.id !== id),
      }));
      notify(isDe ? 'Sparziel gelöscht' : 'Saving goal deleted', 'info', { label: undoLabel, onClick: undoLastChange });
    },
    [applyWithUndo, isDe, notify, undoLabel, undoLastChange]
  );

  // Loans & Records
  const upsertLoan = useCallback(
    (loan: Omit<Loan, 'id' | 'orderNum'> & { id?: string; orderNum?: number }) => {
      updateDataTimestamped((prev) => {
        const id = loan.id ?? generateId();
        const exists = prev.loans.some((l) => l.id === id);
        const nextLoan: Loan = {
          ...loan,
          id,
          orderNum: loan.orderNum ?? prev.loans.length,
        };
        return {
          ...prev,
          loans: exists
            ? prev.loans.map((l) => (l.id === id ? nextLoan : l))
            : [...prev.loans, nextLoan],
        };
      });
      notify(loan.id ? (isDe ? 'Eintrag aktualisiert' : 'Loan updated') : isDe ? 'Kredit / Auslage hinzugefügt' : 'Loan added', 'success');
    },
    [isDe, notify, updateDataTimestamped]
  );

  const deleteLoan = useCallback(
    (id: string) => {
      applyWithUndo((prev) => ({
        ...prev,
        loans: prev.loans.filter((l) => l.id !== id),
        loanRecords: prev.loanRecords.filter((r) => r.loanId !== id),
        transactions: prev.transactions
          .filter((t) => t.loanId !== id)
          .map((t) => (t.sharedSplit?.loanId === id ? { ...t, sharedSplit: undefined } : t)),
      }));
      notify(isDe ? 'Eintrag gelöscht' : 'Loan deleted', 'info', { label: undoLabel, onClick: undoLastChange });
    },
    [applyWithUndo, isDe, notify, undoLabel, undoLastChange]
  );

  const addLoanRecord = useCallback(
    (record: Omit<LoanRecord, 'id'>, createLinkedTransaction = false) => {
      applyWithUndo((prev) => {
        const recId = generateId();
        const nextRec: LoanRecord = { ...record, id: recId };
        let nextTransactions = prev.transactions;

        if (createLinkedTransaction && record.accountId) {
          const loan = prev.loans.find((l) => l.id === record.loanId);
          if (loan) {
            // Fixed interest sign: interest on a BORROW loan is always EXPENSE; on LEND it is INCOME.
            let txType: 'INCOME' | 'EXPENSE';
            if (record.interest) {
              txType = loan.type === 'BORROW' ? 'EXPENSE' : 'INCOME';
            } else if (loan.type === 'BORROW') {
              txType = record.loanRecordType === 'DECREASE' ? 'EXPENSE' : 'INCOME';
            } else {
              txType = record.loanRecordType === 'DECREASE' ? 'INCOME' : 'EXPENSE';
            }

            const linkedTrn: Transaction = {
              id: generateId(),
              type: txType,
              accountId: record.accountId,
              amount: record.amount,
              title: `${loan.name} — ${record.interest ? (isDe ? 'Zinsen' : 'Interest') : record.loanRecordType === 'DECREASE' ? (isDe ? 'Rückzahlung' : 'Repayment') : (isDe ? 'Erhöhung' : 'Added')}`,
              description: record.note,
              dateTime: record.dateTime,
              loanId: loan.id,
              loanRecordId: recId,
            };
            nextTransactions = [linkedTrn, ...prev.transactions];
          }
        }

        return {
          ...prev,
          loanRecords: [nextRec, ...prev.loanRecords],
          transactions: nextTransactions,
        };
      });
      notify(isDe ? 'Tilgung / Eintrag hinzugefügt' : 'Loan record added', 'success', {
        label: undoLabel,
        onClick: undoLastChange,
      });
    },
    [applyWithUndo, isDe, notify, undoLabel, undoLastChange]
  );

  const deleteLoanRecord = useCallback(
    (id: string) => {
      applyWithUndo((prev) => ({
        ...prev,
        loanRecords: prev.loanRecords.filter((r) => r.id !== id),
        transactions: prev.transactions
          .filter((t) => t.loanRecordId !== id)
          .map((t) => (t.sharedSplit?.loanRecordId === id ? { ...t, sharedSplit: undefined } : t)),
      }));
      notify(isDe ? 'Eintrag entfernt' : 'Loan record removed', 'info', { label: undoLabel, onClick: undoLastChange });
    },
    [applyWithUndo, isDe, notify, undoLabel, undoLastChange]
  );

  // Planned Payments
  const upsertPlannedRule = useCallback(
    (rule: Omit<PlannedPaymentRule, 'id'> & { id?: string }) => {
      updateDataTimestamped((prev) => {
        const id = rule.id ?? generateId();
        const exists = prev.plannedPaymentRules.some((r) => r.id === id);
        const nextRule: PlannedPaymentRule = { ...rule, id };
        return {
          ...prev,
          plannedPaymentRules: exists
            ? prev.plannedPaymentRules.map((r) => (r.id === id ? nextRule : r))
            : [...prev.plannedPaymentRules, nextRule],
        };
      });
      notify(rule.id ? (isDe ? 'Dauerauftrag aktualisiert' : 'Planned payment updated') : isDe ? 'Dauerauftrag erstellt' : 'Planned payment created', 'success');
    },
    [isDe, notify, updateDataTimestamped]
  );

  const deletePlannedRule = useCallback(
    (id: string) => {
      applyWithUndo((prev) => ({
        ...prev,
        plannedPaymentRules: prev.plannedPaymentRules.filter((r) => r.id !== id),
      }));
      notify(isDe ? 'Dauerauftrag gelöscht' : 'Planned payment deleted', 'info', { label: undoLabel, onClick: undoLastChange });
    },
    [applyWithUndo, isDe, notify, undoLabel, undoLastChange]
  );

  const payPlannedRule = useCallback(
    (ruleId: string) => {
      applyWithUndo((prev) => {
        const rule = prev.plannedPaymentRules.find((r) => r.id === ruleId);
        if (!rule) return prev;
        const newTrn: Transaction = {
          id: generateId(),
          type: rule.type,
          accountId: rule.accountId,
          amount: rule.amount,
          categoryId: rule.categoryId,
          title: rule.title || (isDe ? 'Geplante Zahlung' : 'Planned Payment'),
          description: rule.description,
          dateTime: new Date().toISOString(),
          recurringRuleId: rule.id,
          paidForDateTime: rule.startDate,
        };
        const nextRules = rule.oneTime
          ? prev.plannedPaymentRules.filter((r) => r.id !== ruleId)
          : prev.plannedPaymentRules.map((r) =>
              r.id === ruleId
                ? { ...r, startDate: advanceDate(r.startDate, r.intervalN, r.intervalType) }
                : r
            );
        return {
          ...prev,
          transactions: [newTrn, ...prev.transactions],
          plannedPaymentRules: nextRules,
        };
      });
      notify(isDe ? 'Zahlung verbucht' : 'Payment recorded', 'success', { label: undoLabel, onClick: undoLastChange });
    },
    [applyWithUndo, isDe, notify, undoLabel, undoLastChange]
  );

  const skipPlannedRule = useCallback(
    (ruleId: string) => {
      applyWithUndo((prev) => {
        const rule = prev.plannedPaymentRules.find((r) => r.id === ruleId);
        if (!rule) return prev;
        const nextRules = rule.oneTime
          ? prev.plannedPaymentRules.filter((r) => r.id !== ruleId)
          : prev.plannedPaymentRules.map((r) =>
              r.id === ruleId
                ? { ...r, startDate: advanceDate(r.startDate, r.intervalN, r.intervalType) }
                : r
            );
        return { ...prev, plannedPaymentRules: nextRules };
      });
      notify(isDe ? 'Fälligkeit übersprungen' : 'Occurrence skipped', 'info', { label: undoLabel, onClick: undoLastChange });
    },
    [applyWithUndo, isDe, notify, undoLabel, undoLastChange]
  );

  // Exchange rates
  const upsertExchangeRate = useCallback(
    (rate: ExchangeRate) => {
      updateDataTimestamped((prev) => {
        const base = rate.baseCurrency.toUpperCase();
        const cur = rate.currency.toUpperCase();
        const exists = prev.exchangeRates.some(
          (r) => r.baseCurrency.toUpperCase() === base && r.currency.toUpperCase() === cur
        );
        const normalized: ExchangeRate = { ...rate, baseCurrency: base, currency: cur };
        return {
          ...prev,
          exchangeRates: exists
            ? prev.exchangeRates.map((r) =>
                r.baseCurrency.toUpperCase() === base && r.currency.toUpperCase() === cur ? normalized : r
              )
            : [...prev.exchangeRates, normalized],
        };
      });
      notify(isDe ? 'Wechselkurs gespeichert' : 'Exchange rate saved', 'success');
    },
    [isDe, notify, updateDataTimestamped]
  );

  const deleteExchangeRate = useCallback(
    (baseCurrency: string, currency: string) => {
      updateDataTimestamped((prev) => ({
        ...prev,
        exchangeRates: prev.exchangeRates.filter(
          (r) =>
            !(
              r.baseCurrency.toUpperCase() === baseCurrency.toUpperCase() &&
              r.currency.toUpperCase() === currency.toUpperCase()
            )
        ),
      }));
      notify(isDe ? 'Wechselkurs entfernt' : 'Exchange rate removed', 'info');
    },
    [isDe, notify, updateDataTimestamped]
  );

  const syncExchangeRates = useCallback(async (): Promise<boolean> => {
    for (const url of EUR_API_URLS) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const json = (await res.json()) as { eur?: Record<string, number> };
        const rates = json.eur;
        if (!rates) continue;

        const targetCodes = ['USD', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', 'CNY', 'INR', 'BRL', 'MXN', 'SEK', 'PLN', 'BGN', 'SGD'];
        updateDataTimestamped((prev) => {
          const existingManual = new Set(
            prev.exchangeRates
              .filter((r) => r.manualOverride)
              .map((r) => `${r.baseCurrency.toUpperCase()}:${r.currency.toUpperCase()}`)
          );
          const merged = new Map(
            prev.exchangeRates.map((r) => [`${r.baseCurrency.toUpperCase()}:${r.currency.toUpperCase()}`, r])
          );
          for (const code of targetCodes) {
            const val = rates[code.toLowerCase()];
            const key = `EUR:${code}`;
            if (typeof val === 'number' && val > 0 && !existingManual.has(key)) {
              merged.set(key, {
                baseCurrency: 'EUR',
                currency: code,
                rate: Math.round(val * 10000) / 10000,
                manualOverride: false,
              });
            }
          }
          return { ...prev, exchangeRates: Array.from(merged.values()) };
        });
        notify(isDe ? 'Wechselkurse aktualisiert (EUR-Basis)' : 'Exchange rates synced (EUR base)', 'success');
        return true;
      } catch {
        continue;
      }
    }
    notify(isDe ? 'Kurs-Feed nicht erreichbar — gespeicherte Kurse aktiv' : 'Could not reach exchange rate feed — using saved rates', 'error');
    return false;
  }, [isDe, notify, updateDataTimestamped]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setBundle((prev) => {
      const onlySyncTimestamp =
        patch.webdav &&
        Object.keys(patch).length === 1 &&
        patch.webdav.lastSyncAt &&
        patch.webdav.lastSyncAt !== prev.data.settings.webdav?.lastSyncAt;
      return {
        ...prev,
        data: {
          ...prev.data,
          updatedAt: onlySyncTimestamp ? prev.data.updatedAt : new Date().toISOString(),
          settings: { ...prev.data.settings, ...patch },
        },
      };
    });
  }, []);

  const updateFeatures = useCallback(
    (patch: Partial<FeatureFlags>) => {
      updateDataTimestamped((prev) => ({
        ...prev,
        features: { ...prev.features, ...patch },
      }));
    },
    [updateDataTimestamped]
  );

  const replaceAllData = useCallback(
    (next: IvyWalletData) => {
      if (isDemoMode) {
        notify(
          isDe ? 'Bitte erst die Demo-Sandbox beenden, bevor Daten wiederhergestellt werden.' : 'Exit Demo Sandbox before restoring data.',
          'error'
        );
        return;
      }
      setBundle((prev) => {
        const normalized = normalizeWalletData({ ...next, updatedAt: new Date().toISOString() });
        const cur = prev.data.settings;
        return {
          data: {
            ...normalized,
            settings: {
              ...normalized.settings,
              pinHash: cur.pinHash,
              pinSalt: cur.pinSalt,
              pinAlgorithm: cur.pinAlgorithm,
              webauthnCredentialId: cur.webauthnCredentialId,
              webauthnLabel: cur.webauthnLabel,
              autoLockOnBlur: cur.autoLockOnBlur,
              autoLockMinutes: cur.autoLockMinutes,
              localEncryptionEnabled: cur.localEncryptionEnabled,
            },
          },
          undoStack: [],
        };
      });
      notify(isDe ? 'Daten erfolgreich wiederhergestellt' : 'Data restored successfully', 'success');
    },
    [isDe, isDemoMode, notify]
  );

  const mergeRemoteData = useCallback(
    (remote: IvyWalletData) => {
      if (isDemoMode) {
        notify(
          isDe ? 'Bitte erst die Demo-Sandbox beenden.' : 'Exit Demo Sandbox first.',
          'error'
        );
        return;
      }
      applyWithUndo((prev) => mergeWalletData(prev, remote));
      notify(
        isDe ? 'Remote-Tresor mit lokalen Daten zusammengeführt' : 'Merged remote encrypted vault with local data',
        'success',
        { label: undoLabel, onClick: undoLastChange }
      );
    },
    [applyWithUndo, isDe, isDemoMode, notify, undoLabel, undoLastChange]
  );

  const clearAllData = useCallback(() => {
    if (isDemoMode) {
      notify(
        isDe ? 'Bitte erst die Demo-Sandbox beenden.' : 'Exit Demo Sandbox first.',
        'error'
      );
      return;
    }
    const seed = createSeedData();
    applyWithUndo((prev) => ({
      ...seed,
      settings: {
        ...seed.settings,
        language: prev.settings.language,
        theme: prev.settings.theme,
        currency: prev.settings.currency,
        pinHash: prev.settings.pinHash,
        pinSalt: prev.settings.pinSalt,
        pinAlgorithm: prev.settings.pinAlgorithm,
        webauthnCredentialId: prev.settings.webauthnCredentialId,
        webauthnLabel: prev.settings.webauthnLabel,
        autoLockOnBlur: prev.settings.autoLockOnBlur,
        autoLockMinutes: prev.settings.autoLockMinutes,
        localEncryptionEnabled: prev.settings.localEncryptionEnabled,
        onboardingDismissed: true,
      },
      accounts: [
        { id: generateId(), name: prev.settings.language === 'de' ? 'Bargeld' : 'Cash', currency: prev.settings.currency, color: '#12B880', icon: 'banknote', includeInBalance: true, orderNum: 0 },
      ],
      categories: seed.categories,
      transactions: [],
      budgets: [],
      savingGoals: [],
      categoryRules: seed.categoryRules,
      loans: [],
      loanRecords: [],
      plannedPaymentRules: [],
    }));
    notify(isDe ? 'Alle lokalen Buchungen gelöscht' : 'All records cleared locally', 'info', {
      label: undoLabel,
      onClick: undoLastChange,
    });
  }, [applyWithUndo, isDe, isDemoMode, notify, undoLabel, undoLastChange]);

  return (
    <WalletContext.Provider
      value={{
        data,
        period,
        setPeriod,
        shiftPeriod,
        periodTransactions,
        toasts,
        hasUnsyncedChanges,
        canUndo: undoStack.length > 0,
        undoLastChange,
        notify,
        dismissToast,
        isDemoMode,
        enterDemoMode,
        exitDemoMode,
        isLocalVaultLocked,
        unlockEncryptedLocalVault,
        enableLocalEncryption,
        disableLocalEncryption,
        updatePin,
        removePin,
        upsertTransaction,
        deleteTransaction,
        bulkDeleteTransactions,
        bulkCategorizeTransactions,
        bulkImportTransactions,
        upsertAccount,
        deleteAccount,
        upsertCategory,
        deleteCategory,
        upsertCategoryRule,
        deleteCategoryRule,
        applyRulesToUncategorized,
        upsertBudget,
        deleteBudget,
        upsertSavingGoal,
        adjustSavingGoalAmount,
        deleteSavingGoal,
        upsertLoan,
        deleteLoan,
        addLoanRecord,
        deleteLoanRecord,
        upsertPlannedRule,
        deletePlannedRule,
        payPlannedRule,
        skipPlannedRule,
        upsertExchangeRate,
        deleteExchangeRate,
        syncExchangeRates,
        updateSettings,
        updateFeatures,
        replaceAllData,
        mergeRemoteData,
        clearAllData,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
};

export function useWallet(): WalletContextValue {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error('useWallet must be used within WalletProvider');
  return ctx;
}
