import React, { useMemo } from 'react';
import { Eye, EyeOff, ArrowDownLeft, ArrowUpRight, Check, FastForward, Plus, ArrowRight, Sparkles, X } from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import type { AppScreen, Transaction, TransactionType } from '../types';
import { useWallet } from '../store/useWalletStore';
import { computeCashflowForecast, computePeriodStats, computeWalletBalance, convertAmount, getPlannedStatus, getTransactionCategoryParts } from '../utils/math';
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
  const { data, periodTransactions, updateSettings, payPlannedRule, skipPlannedRule } = useWallet();
  const { t, lang } = useT();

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
          name: cat?.name ?? 'Uncategorized',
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
  }, [periodTransactions, data.accounts, data.categories, data.settings.currency, data.exchangeRates]);

  const fmt = (val: number, showSign = false) =>
    formatMoney(val, data.settings.currency, {
      showDecimals: data.features.showDecimalNumber,
      hideBalance: data.settings.hideBalance,
      showSign,
    });

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#09090A] dark:text-[#FAFAFC]">
            {data.settings.name || 'Overview'}
          </h1>
          <p className="text-xs text-[#74747A] mt-0.5">
            {data.accounts.length} accounts · {periodTransactions.length} entries in period
          </p>
        </div>
        <div className="flex items-center gap-2">
          <PeriodSelector />
          <button
            type="button"
            onClick={() => updateSettings({ hideBalance: !data.settings.hideBalance })}
            aria-label={data.settings.hideBalance ? 'Show balances' : 'Hide balances'}
            title={data.settings.hideBalance ? 'Show balances' : 'Hide balances'}
            className="p-2 rounded-lg border border-[#EBEBF0] dark:border-[#2A2A2E] bg-white dark:bg-[#141416] text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] transition-colors"
          >
            {data.settings.hideBalance ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Onboarding Welcome Banner if not dismissed */}
      {!data.settings.onboardingDismissed && (
        <div className="surface-card rounded-xl border border-[#5C3DF5]/30 bg-gradient-to-r from-[#5C3DF5]/10 via-[#5C3DF5]/5 to-transparent p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-lg bg-[#5C3DF5] text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </span>
            <div className="text-xs">
              <p className="font-bold text-[#09090A] dark:text-[#FAFAFC] text-sm">
                {lang === 'de' ? 'Willkommen! Eigenes Wallet einrichten?' : 'Welcome! Set up your own wallet?'}
              </p>
              <p className="text-[#74747A]">
                {lang === 'de'
                  ? 'Du siehst aktuell Beispieldaten. Starte den Assistenten, um deine echten Konten & Währung sauber einzurichten.'
                  : 'You are viewing sample data. Launch the setup wizard to configure your real accounts & currency.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
            <button
              type="button"
              onClick={onOpenOnboarding}
              className="px-3.5 py-2 rounded-lg text-xs font-bold bg-[#5C3DF5] text-white hover:bg-[#4D33CC] transition-colors whitespace-nowrap"
            >
              {lang === 'de' ? 'Assistent starten' : 'Start Wizard'}
            </button>
            <button
              type="button"
              onClick={() => updateSettings({ onboardingDismissed: true })}
              className="p-2 rounded-lg text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#1C1C1F]"
              title={lang === 'de' ? 'Beispieldaten behalten' : 'Keep sample data'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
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
                  Buffer goal ({fmt(bufferAmount)})
                </span>
                <span className={`font-semibold font-mono tabular-nums ${bufferOk ? 'text-[#12B880]' : 'text-[#F57A3D]'}`}>
                  {bufferOk ? `${fmt(bufferDiff)} above` : `${fmt(Math.abs(bufferDiff))} below`}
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
              {stats.incomeCount} {stats.incomeCount === 1 ? 'deposit' : 'deposits'}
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
              {stats.expenseCount} {stats.expenseCount === 1 ? 'entry' : 'entries'} · {fmt(stats.net, true)}
            </p>
          </div>
        </button>
      </div>

      {/* Cashflow Forecast & Daily Safe-to-Spend */}
      <div className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#74747A]">
              {t('daily_safe_to_spend')} ({forecast.daysRemaining}d · {formatShortDate(forecast.cycleEndDate)})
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

      {/* Upcoming / Overdue Planned Payments */}
      {duePlanned.length > 0 && (
        <div className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-bold text-[#09090A] dark:text-[#FAFAFC]">
              Upcoming & Overdue Planned Payments ({duePlanned.length})
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('planned')}
              className="text-xs font-semibold text-[#5C3DF5] hover:underline whitespace-nowrap"
            >
              Manage all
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
                      {rule.title || 'Planned Payment'}
                    </p>
                    <p className="text-xs text-[#74747A]">
                      <span className={status === 'overdue' ? 'text-[#F53D3D] font-medium' : 'text-[#F57A3D] font-medium'}>
                        {status === 'overdue' ? 'Overdue' : 'Due soon'}
                      </span>
                      {' · '}
                      {formatShortDate(rule.startDate)}
                      {' · '}
                      {acc?.name ?? 'Account'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-sm font-mono tabular-nums font-bold mr-2 ${rule.type === 'INCOME' ? 'text-[#12B880]' : 'text-[#09090A] dark:text-[#FAFAFC]'}`}>
                      {rule.type === 'INCOME' ? '+' : '-'}
                      {formatMoney(rule.amount, acc?.currency ?? data.settings.currency, {
                        showDecimals: data.features.showDecimalNumber,
                        hideBalance: data.settings.hideBalance,
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() => payPlannedRule(rule.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-[#12B880] text-white hover:bg-[#0C7A56] transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" />
                      {rule.type === 'INCOME' ? 'Get' : 'Pay'}
                    </button>
                    <button
                      type="button"
                      onClick={() => skipPlannedRule(rule.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] text-[#74747A] hover:text-[#09090A] dark:hover:text-[#FAFAFC] transition-colors"
                    >
                      <FastForward className="w-3.5 h-3.5" />
                      Skip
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
                Add First Entry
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
              <p className="text-xs text-[#74747A]">No expenses recorded in this period.</p>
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {data.accounts.map((acc) => {
            const bal = data.transactions.reduce((sum, t) => {
              if (t.type === 'INCOME' && t.accountId === acc.id) return sum + t.amount;
              if (t.type === 'EXPENSE' && t.accountId === acc.id) return sum - t.amount;
              if (t.type === 'TRANSFER') {
                if (t.accountId === acc.id) sum -= t.amount;
                if (t.toAccountId === acc.id) sum += t.toAmount ?? t.amount;
              }
              return sum;
            }, 0);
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
                      {acc.currency}{!acc.includeInBalance ? ' · Excluded' : ''}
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
      </div>
    </div>
  );
};
