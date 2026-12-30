import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  CalendarClock,
  HandCoins,
  Home,
  ListOrdered,
  Lock,
  Moon,
  PieChart,
  PiggyBank,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Tags,
  Target,
  Wallet,
} from 'lucide-react';
import type { AppScreen, Transaction, TransactionType } from '../types';
import { useWallet } from '../store/useWalletStore';
import { formatMoney, formatShortDate } from '../utils/format';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (screen: AppScreen) => void;
  onOpenNewTransaction: (type: TransactionType) => void;
  onEditTransaction: (trn: Transaction) => void;
}

interface PaletteItem {
  id: string;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  onRun: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  onNavigate,
  onOpenNewTransaction,
  onEditTransaction,
}) => {
  const { data, updateSettings } = useWallet();
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const lang = data.settings.language === 'de' ? 'de' : 'en';

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
    }
  }, [open]);

  const baseItems: PaletteItem[] = useMemo(() => {
    const isDark = data.settings.theme === 'DARK' || data.settings.theme === 'AMOLED_DARK';
    return [
      {
        id: 'act-expense',
        label: lang === 'de' ? 'Neue Ausgabe erfassen' : 'New Expense',
        hint: lang === 'de' ? 'Aktion' : 'Action',
        icon: Plus,
        onRun: () => {
          onClose();
          onOpenNewTransaction('EXPENSE');
        },
      },
      {
        id: 'act-income',
        label: lang === 'de' ? 'Neue Einnahme erfassen' : 'New Income',
        hint: lang === 'de' ? 'Aktion' : 'Action',
        icon: Plus,
        onRun: () => {
          onClose();
          onOpenNewTransaction('INCOME');
        },
      },
      {
        id: 'act-transfer',
        label: lang === 'de' ? 'Neue Umbuchung' : 'New Transfer',
        hint: lang === 'de' ? 'Aktion' : 'Action',
        icon: ArrowLeftRight,
        onRun: () => {
          onClose();
          onOpenNewTransaction('TRANSFER');
        },
      },
      {
        id: 'act-theme',
        label: isDark
          ? lang === 'de'
            ? 'Zu hellem Design wechseln'
            : 'Switch to Light Mode'
          : lang === 'de'
          ? 'Zu dunklem Design wechseln'
          : 'Switch to Dark Mode',
        hint: lang === 'de' ? 'Design' : 'Appearance',
        icon: Moon,
        onRun: () => {
          updateSettings({ theme: isDark ? 'LIGHT' : 'DARK' });
          onClose();
        },
      },
      { id: 'nav-home', label: lang === 'de' ? 'Übersicht' : 'Overview', hint: 'Screen', icon: Home, onRun: () => { onNavigate('home'); onClose(); } },
      { id: 'nav-acc', label: lang === 'de' ? 'Konten' : 'Accounts', hint: 'Screen', icon: Wallet, onRun: () => { onNavigate('accounts'); onClose(); } },
      { id: 'nav-tx', label: lang === 'de' ? 'Buchungen' : 'Transactions', hint: 'Screen', icon: ListOrdered, onRun: () => { onNavigate('transactions'); onClose(); } },
      { id: 'nav-ana', label: lang === 'de' ? 'Analysen & Charts' : 'Analytics & Reports', hint: 'Screen', icon: PieChart, onRun: () => { onNavigate('analytics'); onClose(); } },
      { id: 'nav-bud', label: 'Budgets', hint: 'Screen', icon: Target, onRun: () => { onNavigate('budgets'); onClose(); } },
      { id: 'nav-goals', label: lang === 'de' ? 'Spartöpfe' : 'Saving Goals', hint: 'Screen', icon: PiggyBank, onRun: () => { onNavigate('goals'); onClose(); } },
      { id: 'nav-cat', label: lang === 'de' ? 'Kategorien & Auto-Regeln' : 'Categories & Auto-Rules', hint: 'Screen', icon: Tags, onRun: () => { onNavigate('categories'); onClose(); } },
      { id: 'nav-loan', label: lang === 'de' ? 'Kredite & Schulden' : 'Loans', hint: 'Screen', icon: HandCoins, onRun: () => { onNavigate('loans'); onClose(); } },
      { id: 'nav-plan', label: lang === 'de' ? 'Geplante Zahlungen' : 'Planned Payments', hint: 'Screen', icon: CalendarClock, onRun: () => { onNavigate('planned'); onClose(); } },
      { id: 'nav-rates', label: lang === 'de' ? 'Wechselkurse' : 'Exchange Rates', hint: 'Screen', icon: RefreshCw, onRun: () => { onNavigate('exchange-rates'); onClose(); } },
      { id: 'nav-sync', label: 'E2EE WebDAV / Nextcloud Sync', hint: 'Screen', icon: Lock, onRun: () => { onNavigate('sync'); onClose(); } },
      { id: 'nav-set', label: lang === 'de' ? 'Einstellungen' : 'Settings', hint: 'Screen', icon: Settings, onRun: () => { onNavigate('settings'); onClose(); } },
    ];
  }, [data.settings.theme, lang, onClose, onNavigate, onOpenNewTransaction, updateSettings]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matchedActions = baseItems.filter((item) =>
      !q ? true : `${item.label} ${item.hint}`.toLowerCase().includes(q)
    );
    if (!q) return matchedActions.slice(0, 10);

    const txMatches: PaletteItem[] = data.transactions
      .filter((t) => `${t.title ?? ''} ${t.description ?? ''} ${t.amount}`.toLowerCase().includes(q))
      .slice(0, 6)
      .map((t) => ({
        id: `tx-${t.id}`,
        label: t.title || (t.type === 'INCOME' ? 'Income' : 'Expense'),
        hint: `${formatShortDate(t.dateTime)} · ${formatMoney(t.amount, data.settings.currency, { showDecimals: data.features.showDecimalNumber })}`,
        icon: ListOrdered,
        onRun: () => {
          onClose();
          onEditTransaction(t);
        },
      }));

    return [...matchedActions, ...txMatches].slice(0, 12);
  }, [baseItems, query, data.transactions, data.settings.currency, data.features.showDecimalNumber, onClose, onEditTransaction]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((i) => (filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter' && filtered[selectedIdx]) {
      e.preventDefault();
      filtered[selectedIdx].onRun();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-[#EBEBF0] dark:border-[#2A2A2E] bg-white dark:bg-[#141416] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[#EBEBF0] dark:border-[#242428]">
          <Search className="w-4 h-4 text-[#74747A] shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              lang === 'de'
                ? 'Suchen nach Buchung, Ansicht oder Aktion…'
                : 'Search transactions, screens, or quick actions…'
            }
            className="w-full bg-transparent text-sm text-[#09090A] dark:text-[#FAFAFC] focus:outline-none"
          />
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono rounded border border-[#EBEBF0] dark:border-[#2A2A2E] text-[#74747A]">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto py-1.5">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#74747A]">
              {lang === 'de' ? 'Keine Treffer gefunden.' : 'No matching commands or transactions.'}
            </p>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === selectedIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={item.onRun}
                  className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left text-xs transition-colors ${
                    active
                      ? 'bg-[#5C3DF5]/12 text-[#5C3DF5]'
                      : 'text-[#09090A] dark:text-[#FAFAFC] hover:bg-[#EBEBF0]/50 dark:hover:bg-[#1C1C1F]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="font-semibold truncate">{item.label}</span>
                  </div>
                  <span className="text-[11px] font-mono text-[#74747A] shrink-0">{item.hint}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
