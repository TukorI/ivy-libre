import React, { useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  FastForward,
  Plus,
  ArrowRight,
  Sparkles,
  X,
  Zap,
  ShieldAlert,
  TrendingUp,
  FlaskConical,
} from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import type { AppScreen, Transaction, TransactionType } from '../types';
import { useWallet } from '../store/useWalletStore';
import {
  computeAccountBalance,
  computeCashflowForecast,
  computePeriodStats,
  computeWalletBalance,
  convertAmount,
  detectSpendingAnomalies,
  getPlannedStatus,
  getTransactionCategoryParts,
} from '../utils/math';
import { detectSubscriptions } from '../utils/subscriptions';
import { parseQuickAddInput } from '../utils/quickAdd';
import { formatMoney, formatShortDate } from '../utils/format';
import { PeriodSelector } from '../components/PeriodSelector';
import { TransactionList } from '../components/TransactionList';
import { IvyIcon } from '../components/IvyIcon';
import { useT } from '../i18n/translations';

interface HomeViewProps {
  onOpenNewTransaction: (type: TransactionType) => void;
  onEditTransaction: (trn: Transaction) => void;
  onNavigate: (screen: AppScreen) => void;
  onOpenOnboarding?: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  onOpenNewTransaction,
  onEditTransaction,
  onNavigate,
  onOpenOnboarding,
}) => {
  const {
    data,
    periodTransactions,
    updateSettings,
    payPlannedRule,
    skipPlannedRule,
    upsertTransaction,
    isDemoMode,
    enterDemoMode,
    notify,
  } = useWallet();
  const { t, lang } = useT();
  const isDe = lang === 'de';

  const [quickInput, setQuickInput] = useState('');

  const parsedQuick = useMemo(
    () => parseQuickAddInput(quickInput, data.accounts, data.categories, data.categoryRules),
    [quickInput, data.accounts, data.categories, data.categoryRules]
  );

  const handleQuickAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsedQuick) return;
    const accId = parsedQuick.accountId ?? data.accounts[0]?.id;
    if (!accId) {
      notify(isDe ? 'Bitte zuerst ein Konto anlegen' : 'Please create an account first', 'error');
      return;
    }
    const fromAcc = data.accounts.find((a) => a.id === accId);
    const toAcc = parsedQuick.toAccountId ? data.accounts.find((a) => a.id === parsedQuick.toAccountId) : undefined;
    const convertedToAmount =
      parsedQuick.type === 'TRANSFER' && fromAcc && toAcc && fromAcc.currency !== toAcc.currency
        ? Math.round(convertAmount(parsedQuick.amount, fromAcc.currency, toAcc.currency, data.exchangeRates) * 100) / 100
        : parsedQuick.amount;

    upsertTransaction({
      type: parsedQuick.type,
      amount: parsedQuick.amount,
      title: parsedQuick.title,
      accountId: accId,
      toAccountId: parsedQuick.toAccountId,
      toAmount: parsedQuick.type === 'TRANSFER' ? convertedToAmount : undefined,
      categoryId: parsedQuick.categoryId,
      tags: parsedQuick.tags.length > 0 ? parsedQuick.tags : undefined,
      dateTime: parsedQuick.dateTime,
    });
    setQuickInput('');
  };

  const totalBalance = useMemo(
    () => computeWalletBalance(data.accounts, data.transactions, data.settings.currency, data.exchangeRates),
    [data.accounts, data.transactions, data.settings.currency, data.exchangeRates]
  );

  const stats = useMemo(
    () => computePeriodStats(periodTransactions, data.accounts, data.settings.currency, data.exchangeRates),
    [periodTransactions, data.accounts, data.settings.currency, data.exchangeRates]
  );

  const forecast = useMemo(
    () =>
      computeCashflowForecast({
        accounts: data.accounts,
        transactions: data.transactions,
        savingGoals: data.savingGoals,
        plannedRules: data.plannedPaymentRules,
        baseCurrency: data.settings.currency,
        exchangeRates: data.exchangeRates,
        startDayOfMonth: data.settings.startDayOfMonth,
      }),
    [
      data.accounts,
      data.transactions,
      data.savingGoals,
      data.plannedPaymentRules,
      data.settings.currency,
      data.exchangeRates,
      data.settings.startDayOfMonth,
    ]
  );

  const anomalies = useMemo(
    () =>
      detectSpendingAnomalies({
        transactions: data.transactions,
        accounts: data.accounts,
        categories: data.categories,
        baseCurrency: data.settings.currency,
        exchangeRates: data.exchangeRates,
      }),
    [data.transactions, data.accounts, data.categories, data.settings.currency, data.exchangeRates]
  );

  const subscriptionHikes = useMemo(() => {
    const subs = detectSubscriptions({
      transactions: data.transactions,
      plannedRules: data.plannedPaymentRules,
      accounts: data.accounts,
      baseCurrency: data.settings.currency,
      exchangeRates: data.exchangeRates,
      lang,
    });
    return subs.items.filter((s) => (s.priceChangePct ?? 0) > 0).slice(0, 3);
  }, [data.transactions, data.plannedPaymentRules, data.accounts, data.settings.currency, data.exchangeRates, lang]);

  const bufferAmount = data.settings.bufferAmount;
  const bufferDiff = totalBalance - bufferAmount;
  const bufferOk = bufferDiff >= 0;
  const bufferProgress = bufferAmount > 0 ? Math.min(100, Math.max(0, (totalBalance / bufferAmount) * 100)) : 100;

  const duePlanned = useMemo(() => {
    return data.plannedPaymentRules
      .filter((r) => {
        const s = getPlannedStatus(r);
        return s === 'overdue' || s === 'upcoming';
      })
      .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());
  }, [data.plannedPaymentRules]);

  const categoryBreakdown = useMemo(() => {
    const accMap = new Map(data.accounts.map((a) => [a.id, a]));
    const catMap = new Map(data.categories.map((c) => [c.id, c]));
    const totals = new Map<string, { name: string; color: string; value: number }>();
    for (const trn of periodTransactions) {
      if (trn.type !== 'EXPENSE') continue;
      const acc = accMap.get(trn.accountId);
      const currency = acc?.currency ?? data.settings.currency;
      for (const part of getTransactionCategoryParts(trn)) {
        const val = convertAmount(part.amount, currency, data.settings.currency, data.exchangeRates);
        const cat = part.categoryId ? catMap.get(part.categoryId) : undefined;
        const key = cat?.id ?? 'uncategorized';
        const entry = totals.get(key) ?? {
          name: cat?.name ?? (isDe ? 'Ohne Kategorie' : 'Uncategorized'),
          color: cat?.color ?? '#74747A',
          value: 0,
        };
        entry.value += val;
        totals.set(key, entry);
      }
    }
    return Array.from(totals.values())
      .map((item) => ({ ...item, value: Math.round(item.value * 100) / 100 }))
      .sort((a, b) => b.value - a.value);
  }, [periodTransactions, data.accounts, data.categories, data.settings.currency, data.exchangeRates, isDe]);

  const fmt = (val: number, showSign = false) =>
    formatMoney(val, data.settings.currency, {
      showDecimals: data.features.showDecimalNumber,
      hideBalance: data.settings.hideBalance,
      showSign,
      lang,
    });

  const hasGuardAlerts = anomalies.length > 0 || subscriptionHikes.length > 0;

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#09090A] dark:text-[#FAFAFC]">
            {data.settings.name || (isDe ? 'Übersicht' : 'Overview')}
          </h1>
          <p className="text-xs text-[#74747A] mt-0.5">
            {data.accounts.length} {isDe ? (data.accounts.length === 1 ? 'Konto' : 'Konten') : 'accounts'} ·{' '}
            {periodTransactions.length} {isDe ? 'Buchungen im Zeitraum' : 'entries in period'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <PeriodSelector />
          <button
            type="button"
            onClick={() => updateSettings({ hideBalance: !data.settings.hideBalance })}
            aria-label={data.settings.hideBalance ? (isDe ? 'Beträge anzeigen' : 'Show balances') : (isDe ? 'Beträge verbergen' : 'Hide balances')}
            title={data.settings.hideBalance ? (isDe ? 'Beträge anzeigen' : 'Show balances') : (isDe ? 'Beträge verbergen' : 'Hide balances')}
            className="p-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-white dark:bg-[#141416] text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] transition-colors"
          >
            {data.settings.hideBalance ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Onboarding Welcome Banner for empty wallets */}
      {!data.settings.onboardingDismissed && !isDemoMode && data.accounts.length === 0 && (
        <div className="surface-card rounded-xl border border-[#5C3DF5]/30 bg-gradient-to-r from-[#5C3DF5]/10 via-[#5C3DF5]/5 to-transparent p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-lg bg-[#5C3DF5] text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </span>
            <div className="text-xs">
              <p className="font-bold text-[#09090A] dark:text-[#FAFAFC] text-sm">
                {isDe ? 'Willkommen bei Ivy Libre! Bereit zum Starten?' : 'Welcome to Ivy Libre! Ready to get started?'}
              </p>
              <p className="text-[#74747A]">
                {isDe
                  ? 'Dein lokales Wallet ist leer und privat. Richte deine eigenen Konten ein oder teste die App unverbindlich in der Demo-Sandbox.'
                  : 'Your local wallet is clean and private. Set up your own accounts or explore safely in the Demo Sandbox.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-end sm:self-auto shrink-0">
            <button
              type="button"
              onClick={enterDemoMode}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#5C3DF5]/40 text-[#5C3DF5] hover:bg-[#5C3DF5]/10 transition-colors whitespace-nowrap"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              {isDe ? 'Demo-Sandbox testen' : 'Try Demo Sandbox'}
            </button>
            <button
              type="button"
              onClick={onOpenOnboarding}
              className="px-3.5 py-2 rounded-lg text-xs font-bold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] transition-colors whitespace-nowrap"
            >
              {isDe ? 'Assistent starten' : 'Start Wizard'}
            </button>
            <button
              type="button"
              onClick={() => updateSettings({ onboardingDismissed: true })}
              className="p-2 rounded-lg text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#1C1C1F]"
              title={isDe ? 'Hinweis ausblenden' : 'Dismiss'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Inline Natural-Language Quick-Add Bar */}
      {data.accounts.length > 0 && (
        <form
          onSubmit={handleQuickAddSubmit}
          className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-3 flex flex-col sm:flex-row sm:items-center gap-2.5"
        >
          <div className="flex-1 flex items-center gap-2.5 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-[#5C3DF5]/12 text-[#5C3DF5] flex items-center justify-center shrink-0">
              <Zap className="w-4 h-4" />
            </span>
            <input
              type="text"
              value={quickInput}
              onChange={(e) => setQuickInput(e.target.value)}
              placeholder={
                isDe
                  ? 'Schnell-Buchung: z.B. "14,90 REWE #essen", "+2800 Gehalt", "500 Giro -> Tagesgeld"'
                  : 'Quick-Add: e.g. "14.90 Groceries #food", "+2800 Salary", "500 Checking -> Savings"'
              }
              className="w-full bg-transparent text-sm text-[#09090A] dark:text-[#FAFAFC] placeholder:text-[#74747A] focus:outline-none"
            />
          </div>
          {parsedQuick && (() => {
            const quickAcc = parsedQuick.accountId
              ? data.accounts.find((a) => a.id === parsedQuick.accountId)
              : data.accounts[0];
            return (
              <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 border-t sm:border-t-0 pt-2 sm:pt-0 border-[#EBEBF0] dark:border-[#242428]">
                <span className="text-[11px] font-mono text-[#74747A] truncate max-w-[220px]">
                  <strong
                    className={
                      parsedQuick.type === 'INCOME'
                        ? 'text-[#12B880]'
                        : parsedQuick.type === 'TRANSFER'
                        ? 'text-[#5C3DF5]'
                        : 'text-[#F53D3D]'
                    }
                  >
                    {parsedQuick.type === 'INCOME' ? '+' : parsedQuick.type === 'TRANSFER' ? '⇄ ' : '-'}
                    {formatMoney(parsedQuick.amount, quickAcc?.currency ?? data.settings.currency, {
                      showDecimals: data.features.showDecimalNumber,
                      hideBalance: data.settings.hideBalance,
                      lang,
                    })}
                  </strong>
                  {' · '}
                  {parsedQuick.title}
                  {parsedQuick.categoryId &&
                    ` · ${data.categories.find((c) => c.id === parsedQuick.categoryId)?.name ?? ''}`}
                </span>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] transition-colors whitespace-nowrap"
                >
                  {isDe ? 'Buchen ↵' : 'Book ↵'}
                </button>
              </div>
            );
          })()}
        </form>
      )}

      {/* Primary KPI Row: Net Balance + Income + Expense */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-[#74747A]">{t('total_balance')}</p>
            <p className="mt-1.5 text-3xl sm:text-4xl font-extrabold font-mono tabular-nums tracking-tight text-[#09090A] dark:text-[#FAFAFC]">
              {fmt(totalBalance)}
            </p>
          </div>

          {bufferAmount > 0 && (
            <div className="mt-5 pt-4 border-t border-[#EBEBF0] dark:border-[#242428]">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-[#74747A]">
                  {isDe ? 'Puffer-Ziel' : 'Buffer goal'} ({fmt(bufferAmount)})
                </span>
                <span className={`font-semibold font-mono tabular-nums ${bufferOk ? 'text-[#12B880]' : 'text-[#F57A3D]'}`}>
                  {bufferOk
                    ? `${fmt(bufferDiff)} ${isDe ? 'darüber' : 'above'}`
                    : `${fmt(Math.abs(bufferDiff))} ${isDe ? 'darunter' : 'below'}`}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#EBEBF0] dark:bg-[#242428] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${bufferOk ? 'bg-[#12B880]' : 'bg-[#F57A3D]'}`}
                  style={{ width: `${bufferProgress}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => onOpenNewTransaction('INCOME')}
          className="lg:col-span-3 surface-card text-left rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 hover:border-[#12B880]/60 transition-colors flex flex-col justify-between"
        >
          <div className="flex items-center justify-between w-full">
            <span className="text-xs font-medium text-[#74747A]">{t('income')}</span>
            <span className="w-7 h-7 rounded-lg bg-[#12B880]/12 text-[#12B880] flex items-center justify-center">
              <ArrowDownLeft className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-4">
            <p className="text-2xl font-bold font-mono tabular-nums text-[#12B880]">
              {fmt(stats.income)}
            </p>
            <p className="text-xs text-[#74747A] mt-1">
              {stats.incomeCount}{' '}
              {isDe
                ? stats.incomeCount === 1
                  ? 'Eingang'
                  : 'Eingänge'
                : stats.incomeCount === 1
                ? 'deposit'
                : 'deposits'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenNewTransaction('EXPENSE')}
          className="lg:col-span-3 surface-card text-left rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 hover:border-[#F53D3D]/60 transition-colors flex flex-col justify-between"
        >
          <div className="flex items-center justify-between w-full">
            <span className="text-xs font-medium text-[#74747A]">{t('expenses')}</span>
            <span className="w-7 h-7 rounded-lg bg-[#F53D3D]/12 text-[#F53D3D] flex items-center justify-center">
              <ArrowUpRight className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-4">
            <p className="text-2xl font-bold font-mono tabular-nums text-[#09090A] dark:text-[#FAFAFC]">
              {fmt(stats.expense)}
            </p>
            <p className="text-xs text-[#74747A] mt-1">
              {stats.expenseCount}{' '}
              {isDe
                ? stats.expenseCount === 1
                  ? 'Buchung'
                  : 'Buchungen'
                : stats.expenseCount === 1
                ? 'entry'
                : 'entries'}{' '}
              · {fmt(stats.net, true)}
            </p>
          </div>
        </button>
      </div>

      {/* Cashflow Forecast & Daily Safe-to-Spend */}
      <div className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#74747A]">
              {t('daily_safe_to_spend')} ({forecast.daysRemaining}{isDe ? 'T' : 'd'} · {formatShortDate(forecast.cycleEndDate, lang)})
            </p>
            <div className="mt-1 flex items-baseline gap-3">
              <span className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-[#5C3DF5]">
                {fmt(forecast.dailyBudget)}
              </span>
              <span className="text-xs text-[#74747A]">{t('per_day')}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs border-t lg:border-t-0 lg:border-l border-[#EBEBF0] dark:border-[#242428] pt-3 lg:pt-0 lg:pl-6">
            <button
              type="button"
              onClick={() => onNavigate('goals')}
              className="text-left hover:text-[#5C3DF5] transition-colors"
            >
              <p className="text-[#74747A]">{t('saving_pots')}</p>
              <p className="mt-0.5 font-mono tabular-nums font-bold text-[#09090A] dark:text-[#FAFAFC]">
                -{fmt(forecast.reservedInGoals)}
              </p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('planned')}
              className="text-left hover:text-[#5C3DF5] transition-colors"
            >
              <p className="text-[#74747A]">{t('pending_bills')}</p>
              <p className="mt-0.5 font-mono tabular-nums font-bold text-[#F53D3D]">
                -{fmt(forecast.pendingPlannedExpenses)}
              </p>
            </button>
            <div>
              <p className="text-[#74747A]">{t('expected_income')}</p>
              <p className="mt-0.5 font-mono tabular-nums font-bold text-[#12B880]">
                +{fmt(forecast.expectedPlannedIncome)}
              </p>
            </div>
            <div>
              <p className="text-[#74747A]">{t('safe_to_spend_total')}</p>
              <p
                className={`mt-0.5 font-mono tabular-nums font-bold ${
                  forecast.safeToSpendNoIncome >= 0 ? 'text-[#09090A] dark:text-[#FAFAFC]' : 'text-[#F53D3D]'
                }`}
              >
                {fmt(forecast.safeToSpendNoIncome)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Spending & Subscription Anomaly Guard */}
      {hasGuardAlerts && (
        <div className="surface-card rounded-xl border border-[#F57A3D]/35 bg-[#F57A3D]/6 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#F57A3D] shrink-0" />
              <h2 className="text-xs font-bold text-[#09090A] dark:text-[#FAFAFC]">
                {isDe ? 'Ausgaben- & Abo-Wächter' : 'Spending & Subscription Guard'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="text-xs font-semibold text-[#5C3DF5] hover:underline whitespace-nowrap"
            >
              {isDe ? 'Analysen öffnen' : 'Open Analytics'}
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
            {anomalies.map((a) => {
              const linkedTx = a.transactionId ? data.transactions.find((tx) => tx.id === a.transactionId) : undefined;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    if (linkedTx) onEditTransaction(linkedTx);
                    else onNavigate('analytics');
                  }}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-white/80 dark:bg-[#141416] border border-[#EBEBF0] dark:border-[#242428] hover:border-[#F57A3D]/60 text-left transition-colors"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#09090A] dark:text-[#FAFAFC] truncate">
                      {a.kind === 'duplicate'
                        ? isDe
                          ? `Mögliche Doppelbuchung: ${a.title}`
                          : `Possible duplicate: ${a.title}`
                        : isDe
                        ? `Ausgaben-Anstieg: ${a.title}`
                        : `Spending spike: ${a.title}`}
                    </p>
                    <p className="text-[11px] text-[#74747A] truncate">{a.detail}</p>
                  </div>
                  <span className="font-mono tabular-nums font-bold text-[#F57A3D] shrink-0">
                    {fmt(a.amount)}
                  </span>
                </button>
              );
            })}
            {subscriptionHikes.map((sub) => (
              <button
                key={`hike-${sub.key}`}
                type="button"
                onClick={() => onNavigate('planned')}
                className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-white/80 dark:bg-[#141416] border border-[#EBEBF0] dark:border-[#242428] hover:border-[#F57A3D]/60 text-left transition-colors"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[#09090A] dark:text-[#FAFAFC] truncate flex items-center gap-1">
                    <TrendingUp className="w-3.5 h-3.5 text-[#F57A3D] shrink-0" />
                    {isDe ? `Abo-Preiserhöhung: ${sub.title}` : `Subscription hike: ${sub.title}`}
                  </p>
                  <p className="text-[11px] text-[#74747A] truncate">
                    +{sub.priceChangePct}% ({fmt(sub.monthlyEquivalent)}/{isDe ? 'Monat' : 'mo'})
                  </p>
                </div>
                <span className="font-mono tabular-nums font-bold text-[#F57A3D] shrink-0">
                  {fmt(sub.latestAmount)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Upcoming / Overdue Planned Payments */}
      {duePlanned.length > 0 && (
        <div className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-bold text-[#09090A] dark:text-[#FAFAFC]">
              {isDe
                ? `Fällige & anstehende Zahlungen (${duePlanned.length})`
                : `Upcoming & Overdue Planned Payments (${duePlanned.length})`}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('planned')}
              className="text-xs font-semibold text-[#5C3DF5] hover:underline whitespace-nowrap"
            >
              {isDe ? 'Alle verwalten' : 'Manage all'}
            </button>
          </div>
          <div className="divide-y divide-[#EBEBF0] dark:divide-[#242428]">
            {duePlanned.slice(0, 3).map((rule) => {
              const status = getPlannedStatus(rule);
              const acc = data.accounts.find((a) => a.id === rule.accountId);
              return (
                <div key={rule.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#09090A] dark:text-[#FAFAFC] truncate">
                      {rule.title || (isDe ? 'Geplante Zahlung' : 'Planned Payment')}
                    </p>
                    <p className="text-xs text-[#74747A]">
                      <span className={status === 'overdue' ? 'text-[#F53D3D] font-medium' : 'text-[#F57A3D] font-medium'}>
                        {status === 'overdue' ? (isDe ? 'Überfällig' : 'Overdue') : (isDe ? 'Bald fällig' : 'Due soon')}
                      </span>
                      {' · '}
                      {formatShortDate(rule.startDate, lang)}
                      {' · '}
                      {acc?.name ?? (isDe ? 'Konto' : 'Account')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-sm font-mono tabular-nums font-bold mr-2 ${rule.type === 'INCOME' ? 'text-[#12B880]' : 'text-[#09090A] dark:text-[#FAFAFC]'}`}>
                      {rule.type === 'INCOME' ? '+' : '-'}
                      {formatMoney(rule.amount, acc?.currency ?? data.settings.currency, {
                        showDecimals: data.features.showDecimalNumber,
                        hideBalance: data.settings.hideBalance,
                        lang,
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() => payPlannedRule(rule.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-[#12B880] text-white hover:bg-[#0C7A56] transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" />
                      {rule.type === 'INCOME' ? (isDe ? 'Buchen' : 'Get') : (isDe ? 'Bezahlen' : 'Pay')}
                    </button>
                    <button
                      type="button"
                      onClick={() => skipPlannedRule(rule.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] transition-colors"
                    >
                      <FastForward className="w-3.5 h-3.5" />
                      {isDe ? 'Überspringen' : 'Skip'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Split: Recent Transactions + Category Spending Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">{t('recent_transactions')}</h2>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#5C3DF5] hover:underline whitespace-nowrap"
            >
              {t('view_all')}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <TransactionList
            transactions={periodTransactions.slice(0, 12)}
            onSelect={onEditTransaction}
            emptyAction={
              <button
                type="button"
                onClick={() => onOpenNewTransaction('EXPENSE')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#5C3DF5] text-white hover:bg-[#4D33CC]"
              >
                <Plus className="w-3.5 h-3.5" />
                {isDe ? 'Erste Buchung hinzufügen' : 'Add First Entry'}
              </button>
            }
          />
        </div>

        <div className="lg:col-span-4 surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">{t('top_spending')}</h2>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="text-xs font-semibold text-[#5C3DF5] hover:underline whitespace-nowrap"
            >
              {t('nav_analytics')}
            </button>
          </div>

          {categoryBreakdown.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-xs text-[#74747A]">
                {isDe ? 'Keine Ausgaben in diesem Zeitraum.' : 'No expenses recorded in this period.'}
              </p>
            </div>
          ) : (
            <>
              <div className="h-[190px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryBreakdown}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={80}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {categoryBreakdown.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: number) => fmt(val)}
                      contentStyle={{
                        backgroundColor: '#141416',
                        border: '1px solid #2A2A2E',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#FAFAFC',
                      }}
                      itemStyle={{ color: '#FAFAFC' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-4 divide-y divide-[#EBEBF0] dark:divide-[#242428]">
                {categoryBreakdown.slice(0, 5).map((item) => {
                  const pct = stats.expense > 0 ? Math.round((item.value / stats.expense) * 100) : 0;
                  return (
                    <div key={item.name} className="flex items-center justify-between py-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="truncate font-medium text-[#09090A] dark:text-[#FAFAFC]">
                          {item.name}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-[#74747A] shrink-0 ml-2">
                        {fmt(item.value)} · {pct}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Quick Accounts Strip */}
      <div className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">{t('accounts')}</h2>
          <button
            type="button"
            onClick={() => onNavigate('accounts')}
            className="text-xs font-semibold text-[#5C3DF5] hover:underline whitespace-nowrap"
          >
            {t('manage_accounts')}
          </button>
        </div>
        {data.accounts.length === 0 ? (
          <p className="text-xs text-[#74747A] py-4 text-center">
            {isDe ? 'Noch keine Konten angelegt.' : 'No accounts created yet.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {data.accounts.map((acc) => {
              const bal = computeAccountBalance(acc.id, data.transactions);
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => onNavigate('accounts')}
                  className="flex items-center justify-between p-3.5 rounded-lg border border-[#EBEBF0] dark:border-[#242428] hover:border-[#5C3DF5]/50 transition-colors text-left"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: acc.color }}
                    >
                      <IvyIcon name={acc.icon} className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#09090A] dark:text-[#FAFAFC] truncate">{acc.name}</p>
                      <p className="text-[11px] text-[#74747A]">
                        {acc.currency}
                        {!acc.includeInBalance ? (isDe ? ' · Ausgeblendet' : ' · Excluded') : ''}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-mono tabular-nums font-bold text-[#09090A] dark:text-[#FAFAFC] shrink-0 ml-2">
                    {formatMoney(bal, acc.currency, {
                      showDecimals: data.features.showDecimalNumber,
                      hideBalance: data.settings.hideBalance,
                    })}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
