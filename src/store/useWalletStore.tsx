import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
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
import { createSeedData } from '../data/seed';
import { advanceDate, generateId, isTransactionInPeriod } from '../utils/math';
import { applyRulesToTransactions } from '../utils/rules';
import { mergeWalletData } from '../utils/webdav';
import { readWalletFromIndexedDb, writeWalletToIndexedDb } from '../utils/db';

const STORAGE_KEY = 'ivy-libre-wallet-data-v1';

const EUR_API_URLS = [
  'https://currency-api.pages.dev/v1/currencies/eur.json',
  'https://currency-api.pages.dev/v1/currencies/eur.min.json',
  'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/eur.min.json',
];

function normalizeWalletData(parsed: Partial<IvyWalletData>): IvyWalletData {
  const seed = createSeedData();
  return {
    version: parsed.version ?? 3,
    updatedAt: parsed.updatedAt,
    accounts: Array.isArray(parsed.accounts) ? parsed.accounts : seed.accounts,
    categories: Array.isArray(parsed.categories) ? parsed.categories : [],
    transactions: Array.isArray(parsed.transactions) ? parsed.transactions : seed.transactions,
    budgets: Array.isArray(parsed.budgets) ? parsed.budgets : [],
    savingGoals: Array.isArray(parsed.savingGoals) ? parsed.savingGoals : seed.savingGoals,
    categoryRules: Array.isArray(parsed.categoryRules) ? parsed.categoryRules : seed.categoryRules,
    loans: Array.isArray(parsed.loans) ? parsed.loans : [],
    loanRecords: Array.isArray(parsed.loanRecords) ? parsed.loanRecords : [],
    plannedPaymentRules: Array.isArray(parsed.plannedPaymentRules) ? parsed.plannedPaymentRules : [],
    exchangeRates: Array.isArray(parsed.exchangeRates) ? parsed.exchangeRates : seed.exchangeRates,
    settings: {
      ...seed.settings,
      ...(parsed.settings ?? {}),
      language: parsed.settings?.language ?? seed.settings.language,
      webdav: {
        url: parsed.settings?.webdav?.url ?? '',
        username: parsed.settings?.webdav?.username ?? '',
        filename: parsed.settings?.webdav?.filename ?? 'ivy-libre-vault.ivye2ee',
        lastSyncAt: parsed.settings?.webdav?.lastSyncAt,
      },
      supportUrl: parsed.settings?.supportUrl ?? 'https://buymeacoffee.com/tukori',
    },
    features: { ...seed.features, ...(parsed.features ?? {}) },
  };
}

function loadInitialData(): IvyWalletData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<IvyWalletData>;
      if (parsed && Array.isArray(parsed.accounts) && Array.isArray(parsed.transactions)) {
        return normalizeWalletData(parsed);
      }
    }
  } catch {
    // Fallback to clean seed data if storage is unreadable
  }
  return createSeedData();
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
  resetDemoData: () => void;
  clearAllData: () => void;
}

const WalletContext = createContext<WalletContextValue | null>(null);

export const WalletProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [data, setData] = useState<IvyWalletData>(loadInitialData);
  const [undoStack, setUndoStack] = useState<IvyWalletData[]>([]);
  const [hydratedIdb, setHydratedIdb] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const now = new Date();
  const [period, setPeriod] = useState<TimePeriod>({
    month: now.getMonth(),
    year: now.getFullYear(),
    mode: 'month',
  });

  // Hydrate from IndexedDB on startup (supports large multi-year datasets >5MB)
  useEffect(() => {
    let active = true;
    readWalletFromIndexedDb().then((stored) => {
      if (!active) return;
      if (stored && Array.isArray(stored.accounts) && Array.isArray(stored.transactions)) {
        const normalized = normalizeWalletData(stored);
        setData((prev) => {
          const prevTs = prev.updatedAt ? new Date(prev.updatedAt).getTime() : 0;
          const idbTs = normalized.updatedAt ? new Date(normalized.updatedAt).getTime() : 0;
          return idbTs >= prevTs || normalized.transactions.length > prev.transactions.length ? normalized : prev;
        });
      }
      setHydratedIdb(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (hydratedIdb) {
      void writeWalletToIndexedDb(data);
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // IndexedDB handles large payloads when localStorage quota is full
    }
  }, [data, hydratedIdb]);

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

  const undoLastChange = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const snapshot = stack[stack.length - 1];
      setData({ ...snapshot, updatedAt: new Date().toISOString() });
      return stack.slice(0, -1);
    });
    notify('Change undone', 'info');
  }, [notify]);

  const applyWithUndo = useCallback((updater: (prev: IvyWalletData) => IvyWalletData) => {
    setData((prev) => {
      setUndoStack((stack) => [...stack.slice(-9), prev]);
      const next = updater(prev);
      return { ...next, updatedAt: new Date().toISOString() };
    });
  }, []);

  const hasUnsyncedChanges = useMemo(() => {
    if (!data.updatedAt) return false;
    const lastSync = data.settings.webdav?.lastSyncAt;
    if (!lastSync) return true;
    return new Date(data.updatedAt).getTime() > new Date(lastSync).getTime() + 1500;
  }, [data.updatedAt, data.settings.webdav?.lastSyncAt]);

  const shiftPeriod = useCallback((delta: number) => {
    setPeriod((prev) => {
      if (prev.mode === 'year') {
        return { ...prev, year: prev.year + delta };
      }
      if (prev.mode === 'month') {
        const d = new Date(prev.year, prev.month + delta, 1);
        return { ...prev, month: d.getMonth(), year: d.getFullYear() };
      }
      return prev;
    });
  }, []);

  const periodTransactions = useMemo(() => {
    return data.transactions
      .filter((t) => isTransactionInPeriod(t, period, data.settings.startDayOfMonth))
      .sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime());
  }, [data.transactions, period, data.settings.startDayOfMonth]);

  const upsertTransaction = useCallback(
    (trn: Omit<Transaction, 'id'> & { id?: string }) => {
      setData((prev) => {
        const id = trn.id ?? generateId();
        const exists = prev.transactions.some((t) => t.id === id);
        const nextItem: Transaction = { ...trn, id };
        return {
          ...prev,
          updatedAt: new Date().toISOString(),
          transactions: exists
            ? prev.transactions.map((t) => (t.id === id ? nextItem : t))
            : [nextItem, ...prev.transactions],
        };
      });
      notify(trn.id ? 'Transaction updated' : 'Transaction added', 'success');
    },
    [notify]
  );

  const deleteTransaction = useCallback(
    (id: string) => {
      applyWithUndo((prev) => ({
        ...prev,
        transactions: prev.transactions.filter((t) => t.id !== id),
      }));
      notify('Transaction deleted', 'info', { label: 'Undo', onClick: undoLastChange });
    },
    [applyWithUndo, notify, undoLastChange]
  );

  const bulkDeleteTransactions = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      applyWithUndo((prev) => ({
        ...prev,
        transactions: prev.transactions.filter((t) => !idSet.has(t.id)),
      }));
      notify(`Deleted ${ids.length} transactions`, 'info', { label: 'Undo', onClick: undoLastChange });
    },
    [applyWithUndo, notify, undoLastChange]
  );

  const bulkCategorizeTransactions = useCallback(
    (ids: string[], categoryId?: string) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      applyWithUndo((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          idSet.has(t.id) && t.type !== 'TRANSFER'
            ? { ...t, categoryId: categoryId || undefined, splits: undefined }
            : t
        ),
      }));
      notify(`Updated category on ${ids.length} transactions`, 'success', {
        label: 'Undo',
        onClick: undoLastChange,
      });
    },
    [applyWithUndo, notify, undoLastChange]
  );

  const bulkImportTransactions = useCallback(
    (transactions: Transaction[], newAccounts: Account[], newCategories: Category[]) => {
      applyWithUndo((prev) => ({
        ...prev,
        accounts: [...prev.accounts, ...newAccounts],
        categories: [...prev.categories, ...newCategories],
        transactions: [...transactions, ...prev.transactions],
      }));
    },
    [applyWithUndo]
  );

  const upsertAccount = useCallback(
    (acc: Omit<Account, 'id' | 'orderNum'> & { id?: string; orderNum?: number }) => {
      setData((prev) => {
        const id = acc.id ?? generateId();
        const exists = prev.accounts.some((a) => a.id === id);
        const orderNum = acc.orderNum ?? prev.accounts.length;
        const item: Account = { ...acc, id, orderNum };
        return {
          ...prev,
          accounts: exists
            ? prev.accounts.map((a) => (a.id === id ? item : a))
            : [...prev.accounts, item],
        };
      });
      notify(acc.id ? 'Account updated' : 'Account created', 'success');
    },
    [notify]
  );

  const deleteAccount = useCallback(
    (id: string) => {
      setData((prev) => ({
        ...prev,
        accounts: prev.accounts.filter((a) => a.id !== id),
        transactions: prev.transactions.filter((t) => t.accountId !== id && t.toAccountId !== id),
        plannedPaymentRules: prev.plannedPaymentRules.filter((r) => r.accountId !== id),
      }));
      notify('Account removed', 'info');
    },
    [notify]
  );

  const upsertCategory = useCallback(
    (cat: Omit<Category, 'id' | 'orderNum'> & { id?: string; orderNum?: number }) => {
      setData((prev) => {
        const id = cat.id ?? generateId();
        const exists = prev.categories.some((c) => c.id === id);
        const orderNum = cat.orderNum ?? prev.categories.length;
        const item: Category = { ...cat, id, orderNum };
        return {
          ...prev,
          categories: exists
            ? prev.categories.map((c) => (c.id === id ? item : c))
            : [...prev.categories, item],
        };
      });
      notify(cat.id ? 'Category updated' : 'Category created', 'success');
    },
    [notify]
  );

  const deleteCategory = useCallback(
    (id: string) => {
      setData((prev) => ({
        ...prev,
        categories: prev.categories.filter((c) => c.id !== id),
        categoryRules: prev.categoryRules.filter((r) => r.categoryId !== id),
        transactions: prev.transactions.map((t) => (t.categoryId === id ? { ...t, categoryId: undefined } : t)),
        budgets: prev.budgets.map((b) => ({
          ...b,
          categoryIds: b.categoryIds.filter((cid) => cid !== id),
        })),
      }));
      notify('Category removed', 'info');
    },
    [notify]
  );

  const upsertCategoryRule = useCallback(
    (rule: Omit<CategoryRule, 'id'> & { id?: string }) => {
      setData((prev) => {
        const id = rule.id ?? generateId();
        const exists = prev.categoryRules.some((r) => r.id === id);
        const item: CategoryRule = { ...rule, id };
        return {
          ...prev,
          categoryRules: exists
            ? prev.categoryRules.map((r) => (r.id === id ? item : r))
            : [item, ...prev.categoryRules],
        };
      });
      notify(rule.id ? 'Rule updated' : 'Rule created', 'success');
    },
    [notify]
  );

  const deleteCategoryRule = useCallback(
    (id: string) => {
      setData((prev) => ({
        ...prev,
        categoryRules: prev.categoryRules.filter((r) => r.id !== id),
      }));
      notify('Rule deleted', 'info');
    },
    [notify]
  );

  const applyRulesToUncategorized = useCallback(() => {
    let matched = 0;
    setData((prev) => {
      const res = applyRulesToTransactions(prev.transactions, prev.categoryRules);
      matched = res.matchedCount;
      return { ...prev, transactions: res.updated };
    });
    notify(
      matched > 0
        ? `Auto-categorized ${matched} uncategorized transaction${matched === 1 ? '' : 's'}`
        : 'No uncategorized transactions matched current rules',
      matched > 0 ? 'success' : 'info'
    );
    return matched;
  }, [notify]);

  const upsertBudget = useCallback(
    (budget: Omit<Budget, 'id' | 'orderId'> & { id?: string; orderId?: number }) => {
      setData((prev) => {
        const id = budget.id ?? generateId();
        const exists = prev.budgets.some((b) => b.id === id);
        const orderId = budget.orderId ?? prev.budgets.length;
        const item: Budget = { ...budget, id, orderId };
        return {
          ...prev,
          budgets: exists ? prev.budgets.map((b) => (b.id === id ? item : b)) : [...prev.budgets, item],
        };
      });
      notify(budget.id ? 'Budget updated' : 'Budget created', 'success');
    },
    [notify]
  );

  const deleteBudget = useCallback(
    (id: string) => {
      setData((prev) => ({
        ...prev,
        budgets: prev.budgets.filter((b) => b.id !== id),
      }));
      notify('Budget deleted', 'info');
    },
    [notify]
  );

  const upsertSavingGoal = useCallback(
    (goal: Omit<SavingGoal, 'id' | 'orderNum'> & { id?: string; orderNum?: number }) => {
      setData((prev) => {
        const id = goal.id ?? generateId();
        const exists = prev.savingGoals.some((g) => g.id === id);
        const orderNum = goal.orderNum ?? prev.savingGoals.length;
        const item: SavingGoal = { ...goal, id, orderNum };
        return {
          ...prev,
          savingGoals: exists
            ? prev.savingGoals.map((g) => (g.id === id ? item : g))
            : [...prev.savingGoals, item],
        };
      });
      notify(goal.id ? 'Saving goal updated' : 'Saving goal created', 'success');
    },
    [notify]
  );

  const adjustSavingGoalAmount = useCallback(
    (id: string, delta: number) => {
      setData((prev) => ({
        ...prev,
        savingGoals: prev.savingGoals.map((g) =>
          g.id === id ? { ...g, savedAmount: Math.max(0, Math.round((g.savedAmount + delta) * 100) / 100) } : g
        ),
      }));
      notify(delta >= 0 ? 'Added funds to saving goal' : 'Withdrew from saving goal', 'success');
    },
    [notify]
  );

  const deleteSavingGoal = useCallback(
    (id: string) => {
      setData((prev) => ({
        ...prev,
        savingGoals: prev.savingGoals.filter((g) => g.id !== id),
      }));
      notify('Saving goal removed', 'info');
    },
    [notify]
  );

  const upsertLoan = useCallback(
    (loan: Omit<Loan, 'id' | 'orderNum'> & { id?: string; orderNum?: number }) => {
      setData((prev) => {
        const id = loan.id ?? generateId();
        const exists = prev.loans.some((l) => l.id === id);
        const orderNum = loan.orderNum ?? prev.loans.length;
        const item: Loan = { ...loan, id, orderNum };
        return {
          ...prev,
          loans: exists ? prev.loans.map((l) => (l.id === id ? item : l)) : [...prev.loans, item],
        };
      });
      notify(loan.id ? 'Loan updated' : 'Loan added', 'success');
    },
    [notify]
  );

  const deleteLoan = useCallback(
    (id: string) => {
      setData((prev) => ({
        ...prev,
        loans: prev.loans.filter((l) => l.id !== id),
        loanRecords: prev.loanRecords.filter((r) => r.loanId !== id),
      }));
      notify('Loan deleted', 'info');
    },
    [notify]
  );

  const addLoanRecord = useCallback(
    (record: Omit<LoanRecord, 'id'>, createLinkedTransaction = false) => {
      setData((prev) => {
        const id = generateId();
        const item: LoanRecord = { ...record, id };
        const loan = prev.loans.find((l) => l.id === record.loanId);
        let transactions = prev.transactions;
        if (createLinkedTransaction && record.accountId && loan) {
          const isIncome =
            (loan.type === 'LEND' && record.loanRecordType === 'DECREASE') ||
            (loan.type === 'BORROW' && record.loanRecordType === 'INCREASE');
          transactions = [
            {
              id: generateId(),
              type: isIncome ? 'INCOME' : 'EXPENSE',
              accountId: record.accountId,
              amount: record.amount,
              title: `${loan.name} (${record.interest ? 'Interest' : record.loanRecordType === 'DECREASE' ? 'Repayment' : 'Top-up'})`,
              description: record.note,
              dateTime: record.dateTime,
              loanId: loan.id,
              loanRecordId: id,
            },
            ...transactions,
          ];
        }
        return {
          ...prev,
          loanRecords: [item, ...prev.loanRecords],
          transactions,
        };
      });
      notify('Loan record added', 'success');
    },
    [notify]
  );

  const deleteLoanRecord = useCallback(
    (id: string) => {
      setData((prev) => ({
        ...prev,
        loanRecords: prev.loanRecords.filter((r) => r.id !== id),
      }));
      notify('Record deleted', 'info');
    },
    [notify]
  );

  const upsertPlannedRule = useCallback(
    (rule: Omit<PlannedPaymentRule, 'id'> & { id?: string }) => {
      setData((prev) => {
        const id = rule.id ?? generateId();
        const exists = prev.plannedPaymentRules.some((r) => r.id === id);
        const item: PlannedPaymentRule = { ...rule, id };
        return {
          ...prev,
          plannedPaymentRules: exists
            ? prev.plannedPaymentRules.map((r) => (r.id === id ? item : r))
            : [...prev.plannedPaymentRules, item],
        };
      });
      notify(rule.id ? 'Planned payment updated' : 'Planned payment added', 'success');
    },
    [notify]
  );

  const deletePlannedRule = useCallback(
    (id: string) => {
      setData((prev) => ({
        ...prev,
        plannedPaymentRules: prev.plannedPaymentRules.filter((r) => r.id !== id),
      }));
      notify('Planned payment removed', 'info');
    },
    [notify]
  );

  const payPlannedRule = useCallback(
    (ruleId: string) => {
      setData((prev) => {
        const rule = prev.plannedPaymentRules.find((r) => r.id === ruleId);
        if (!rule) return prev;
        const newTrn: Transaction = {
          id: generateId(),
          type: rule.type,
          accountId: rule.accountId,
          amount: rule.amount,
          categoryId: rule.categoryId,
          title: rule.title,
          description: rule.description,
          dateTime: new Date().toISOString(),
          recurringRuleId: rule.id,
          paidForDateTime: rule.startDate,
        };
        const nextRules = rule.oneTime
          ? prev.plannedPaymentRules.filter((r) => r.id !== ruleId)
          : prev.plannedPaymentRules.map((r) =>
              r.id === ruleId ? { ...r, startDate: advanceDate(r.startDate, r.intervalN, r.intervalType) } : r
            );
        return {
          ...prev,
          transactions: [newTrn, ...prev.transactions],
          plannedPaymentRules: nextRules,
        };
      });
      notify('Planned payment recorded', 'success');
    },
    [notify]
  );

  const skipPlannedRule = useCallback(
    (ruleId: string) => {
      setData((prev) => {
        const rule = prev.plannedPaymentRules.find((r) => r.id === ruleId);
        if (!rule) return prev;
        const nextRules = rule.oneTime
          ? prev.plannedPaymentRules.filter((r) => r.id !== ruleId)
          : prev.plannedPaymentRules.map((r) =>
              r.id === ruleId ? { ...r, startDate: advanceDate(r.startDate, r.intervalN, r.intervalType) } : r
            );
        return { ...prev, plannedPaymentRules: nextRules };
      });
      notify('Skipped to next occurrence', 'info');
    },
    [notify]
  );

  const upsertExchangeRate = useCallback(
    (rate: ExchangeRate) => {
      setData((prev) => {
        const base = rate.baseCurrency.toUpperCase();
        const cur = rate.currency.toUpperCase();
        const exists = prev.exchangeRates.some(
          (r) => r.baseCurrency.toUpperCase() === base && r.currency.toUpperCase() === cur
        );
        const nextItem: ExchangeRate = { ...rate, baseCurrency: base, currency: cur };
        return {
          ...prev,
          exchangeRates: exists
            ? prev.exchangeRates.map((r) =>
                r.baseCurrency.toUpperCase() === base && r.currency.toUpperCase() === cur ? nextItem : r
              )
            : [...prev.exchangeRates, nextItem],
        };
      });
      notify(`Rate saved for ${rate.currency.toUpperCase()}`, 'success');
    },
    [notify]
  );

  const deleteExchangeRate = useCallback((baseCurrency: string, currency: string) => {
    setData((prev) => ({
      ...prev,
      exchangeRates: prev.exchangeRates.filter(
        (r) => !(r.baseCurrency === baseCurrency && r.currency === currency)
      ),
    }));
  }, []);

  const syncExchangeRates = useCallback(async (): Promise<boolean> => {
    for (const url of EUR_API_URLS) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const json = (await res.json()) as { eur?: Record<string, number> };
        const rates = json?.eur;
        if (!rates) continue;
        const major = ['USD', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', 'CNY', 'INR', 'BRL', 'MXN', 'SEK', 'PLN', 'BGN', 'SGD'];
        setData((prev) => {
          const existingManual = new Set(
            prev.exchangeRates
              .filter((r) => r.manualOverride)
              .map((r) => `${r.baseCurrency}:${r.currency}`)
          );
          const merged = new Map<string, ExchangeRate>();
          for (const r of prev.exchangeRates) {
            merged.set(`${r.baseCurrency}:${r.currency}`, r);
          }
          for (const code of major) {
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
        notify('Exchange rates synced (EUR base)', 'success');
        return true;
      } catch {
        continue;
      }
    }
    notify('Could not reach exchange rate feed — using saved rates', 'error');
    return false;
  }, [notify]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setData((prev) => {
      const onlySyncTimestamp =
        patch.webdav &&
        Object.keys(patch).length === 1 &&
        patch.webdav.lastSyncAt &&
        patch.webdav.lastSyncAt !== prev.settings.webdav?.lastSyncAt;
      return {
        ...prev,
        updatedAt: onlySyncTimestamp ? prev.updatedAt : new Date().toISOString(),
        settings: { ...prev.settings, ...patch },
      };
    });
  }, []);

  const updateFeatures = useCallback((patch: Partial<FeatureFlags>) => {
    setData((prev) => ({
      ...prev,
      features: { ...prev.features, ...patch },
    }));
  }, []);

  const replaceAllData = useCallback(
    (next: IvyWalletData) => {
      setData(normalizeWalletData({ ...next, updatedAt: new Date().toISOString() }));
      notify('Data restored successfully', 'success');
    },
    [notify]
  );

  const mergeRemoteData = useCallback(
    (remote: IvyWalletData) => {
      applyWithUndo((prev) => mergeWalletData(prev, remote));
      notify('Merged remote encrypted vault with local data', 'success', {
        label: 'Undo',
        onClick: undoLastChange,
      });
    },
    [applyWithUndo, notify, undoLastChange]
  );

  const resetDemoData = useCallback(() => {
    setData(createSeedData());
    notify('Sample data restored', 'info');
  }, [notify]);

  const clearAllData = useCallback(() => {
    const seed = createSeedData();
    applyWithUndo(() => ({
      ...seed,
      accounts: [
        { id: generateId(), name: 'Cash', currency: seed.settings.currency, color: '#12B880', icon: 'banknote', includeInBalance: true, orderNum: 0 },
      ],
      categories: [],
      transactions: [],
      budgets: [],
      savingGoals: [],
      categoryRules: [],
      loans: [],
      loanRecords: [],
      plannedPaymentRules: [],
    }));
    notify('All records cleared locally', 'info', { label: 'Undo', onClick: undoLastChange });
  }, [applyWithUndo, notify, undoLastChange]);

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
        resetDemoData,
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
