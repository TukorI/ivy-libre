import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import { Download, Printer, SlidersHorizontal, AlertTriangle, ArrowUpRight } from 'lucide-react';
import type { TimePeriod, TransactionType } from '../types';
import { useWallet } from '../store/useWalletStore';
import {
  computeCashflowTimeline,
  computePeriodStats,
  convertAmount,
  getTransactionCategoryParts,
  isTransactionInPeriod,
} from '../utils/math';
import { formatMoney, formatPeriodLabel } from '../utils/format';
import { downloadFile, exportTransactionsToCsv } from '../utils/csv';
import { generatePrintableFinancialReport } from '../utils/pdf';
import { PeriodSelector } from '../components/PeriodSelector';
import { IvyIcon } from '../components/IvyIcon';
import { useT } from '../i18n/translations';

export interface AnalyticsDrilldownFilter {
  categoryId?: string;
  type?: 'ALL' | TransactionType;
  tag?: string;
  period?: TimePeriod;
}

interface AnalyticsViewProps {
  onDrilldownToTransactions?: (filter: AnalyticsDrilldownFilter) => void;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ onDrilldownToTransactions }) => {
  const { data, period, setPeriod, periodTransactions, notify } = useWallet();
  const { t, lang } = useT();
  const isDe = lang === 'de';
  const [chartType, setChartType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);

  const handleDrilldown = (filter: AnalyticsDrilldownFilter) => {
    if (filter.period) {
      setPeriod(filter.period);
    }
    onDrilldownToTransactions?.(filter);
  };

  // Interactive Cashflow Timeline & What-If Simulator state
  const [timelineDays, setTimelineDays] = useState<30 | 90>(30);
  const [whatIfExpense, setWhatIfExpense] = useState<number>(0);
  const [whatIfDayOffset, setWhatIfDayOffset] = useState<number>(5);

  const stats = useMemo(
    () => computePeriodStats(periodTransactions, data.accounts, data.settings.currency, data.exchangeRates),
    [periodTransactions, data.accounts, data.settings.currency, data.exchangeRates]
  );

  const breakdown = useMemo(() => {
    const accMap = new Map(data.accounts.map((a) => [a.id, a]));
    const catMap = new Map(data.categories.map((c) => [c.id, c]));
    const map = new Map<string, { id: string; name: string; color: string; icon: string; amount: number; count: number }>();

    for (const trn of periodTransactions) {
      if (trn.type !== chartType) continue;
      const acc = accMap.get(trn.accountId);
      const currency = acc?.currency ?? data.settings.currency;
      const seenCatsForTx = new Set<string>();

      for (const part of getTransactionCategoryParts(trn)) {
        const val = convertAmount(part.amount, currency, data.settings.currency, data.exchangeRates);
        const cat = part.categoryId ? catMap.get(part.categoryId) : undefined;
        const id = cat?.id ?? 'uncategorized';
        const entry = map.get(id) ?? {
          id,
          name: cat?.name ?? (isDe ? 'Ohne Kategorie' : 'Uncategorized'),
          color: cat?.color ?? '#74747A',
          icon: cat?.icon ?? 'wallet',
          amount: 0,
          count: 0,
        };
        entry.amount += val;
        if (!seenCatsForTx.has(id)) {
          entry.count += 1;
          seenCatsForTx.add(id);
        }
        map.set(id, entry);
      }
    }

    return Array.from(map.values())
      .map((item) => ({ ...item, amount: Math.round(item.amount * 100) / 100 }))
      .sort((a, b) => b.amount - a.amount);
  }, [periodTransactions, chartType, data.accounts, data.categories, data.settings.currency, data.exchangeRates, isDe]);

  const totalAmount = chartType === 'EXPENSE' ? stats.expense : stats.income;

  // 6 months cashflow + Net Worth progression anchored on the selected period and honoring startDayOfMonth
  const { monthlyTrend, netWorthTrend } = useMemo(() => {
    const accMap = new Map(data.accounts.map((a) => [a.id, a]));
    const today = new Date();
    const anchorYear = period.mode === 'all' ? today.getFullYear() : period.year;
    const anchorMonth =
      period.mode === 'all'
        ? today.getMonth()
        : period.mode === 'year'
        ? period.year === today.getFullYear()
          ? today.getMonth()
          : 11
        : period.month;
    const startDay = Math.min(Math.max(1, data.settings.startDayOfMonth || 1), 28);

    const months: {
      year: number;
      month: number;
      label: string;
      endTs: number;
      income: number;
      expense: number;
    }[] = [];

    for (let i = 5; i >= 0; i--) {
      const labelDate = new Date(anchorYear, anchorMonth - i, 1);
      const y = labelDate.getFullYear();
      const m = labelDate.getMonth();
      const cycleEnd = new Date(y, m + 1, startDay, 0, 0, 0, 0);
      const endTs = cycleEnd.getTime() - 1;
      months.push({
        year: y,
        month: m,
        label: labelDate.toLocaleDateString(isDe ? 'de-DE' : 'en-US', { month: 'short' }),
        endTs,
        income: 0,
        expense: 0,
      });
    }

    for (const m of months) {
      const monthPeriod = { year: m.year, month: m.month, mode: 'month' as const };
      for (const trn of data.transactions) {
        if (trn.type === 'TRANSFER') continue;
        if (!isTransactionInPeriod(trn, monthPeriod, startDay)) continue;
        const acc = accMap.get(trn.accountId);
        const val = convertAmount(trn.amount, acc?.currency ?? data.settings.currency, data.settings.currency, data.exchangeRates);
        if (trn.type === 'INCOME') m.income += val;
        else m.expense += val;
      }
    }

    const netWorthSeries = months.map((m) => {
      let total = 0;
      for (const acc of data.accounts) {
        if (!acc.includeInBalance) continue;
        let bal = 0;
        for (const trn of data.transactions) {
          if (new Date(trn.dateTime).getTime() > m.endTs) continue;
          if (trn.type === 'INCOME' && trn.accountId === acc.id) bal += trn.amount;
          else if (trn.type === 'EXPENSE' && trn.accountId === acc.id) bal -= trn.amount;
          else if (trn.type === 'TRANSFER') {
            if (trn.accountId === acc.id) bal -= trn.amount;
            if (trn.toAccountId === acc.id) bal += trn.toAmount ?? trn.amount;
          }
        }
        total += convertAmount(bal, acc.currency, data.settings.currency, data.exchangeRates);
      }
      return {
        label: m.label,
        netWorth: Math.round(total * 100) / 100,
      };
    });

    return {
      monthlyTrend: months.map((m) => ({
        ...m,
        income: Math.round(m.income * 100) / 100,
        expense: Math.round(m.expense * 100) / 100,
      })),
      netWorthTrend: netWorthSeries,
    };
  }, [
    data.transactions,
    data.accounts,
    data.settings.currency,
    data.settings.startDayOfMonth,
    data.exchangeRates,
    period.year,
    period.month,
    period.mode,
    isDe,
  ]);

  // Interactive Cashflow Timeline + What-If Simulator
  const timeline = useMemo(
    () =>
      computeCashflowTimeline({
        accounts: data.accounts,
        transactions: data.transactions,
        savingGoals: data.savingGoals,
        plannedRules: data.plannedPaymentRules,
        baseCurrency: data.settings.currency,
        exchangeRates: data.exchangeRates,
        days: timelineDays,
        whatIfExpense: Math.max(0, whatIfExpense),
        whatIfDayOffset: Math.min(timelineDays, Math.max(0, whatIfDayOffset)),
      }),
    [
      data.accounts,
      data.transactions,
      data.savingGoals,
      data.plannedPaymentRules,
      data.settings.currency,
      data.exchangeRates,
      timelineDays,
      whatIfExpense,
      whatIfDayOffset,
    ]
  );

  // Daily spending heatmap for selected month
  const heatmapMonthLabel = useMemo(
    () => formatPeriodLabel({ year: period.year, month: period.month, mode: 'month' }, lang),
    [period.year, period.month, lang]
  );

  const heatmapDays = useMemo(() => {
    const year = period.year;
    const month = period.month;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7; // Monday = 0
    const accMap = new Map(data.accounts.map((a) => [a.id, a]));
    const totalsByDay = new Map<number, number>();

    for (const trn of data.transactions) {
      if (trn.type !== 'EXPENSE') continue;
      const d = new Date(trn.dateTime);
      if (d.getFullYear() !== year || d.getMonth() !== month) continue;
      const acc = accMap.get(trn.accountId);
      const val = convertAmount(trn.amount, acc?.currency ?? data.settings.currency, data.settings.currency, data.exchangeRates);
      totalsByDay.set(d.getDate(), (totalsByDay.get(d.getDate()) ?? 0) + val);
    }

    const maxDay = Math.max(1, ...Array.from(totalsByDay.values()));
    return {
      firstWeekday,
      cells: Array.from({ length: daysInMonth }, (_, i) => {
        const day = i + 1;
        const spent = Math.round((totalsByDay.get(day) ?? 0) * 100) / 100;
        const ratio = spent / maxDay;
        return { day, spent, ratio };
      }),
    };
  }, [data.transactions, data.accounts, data.settings.currency, data.exchangeRates, period.year, period.month]);

  const tagSummary = useMemo(() => {
    const accMap = new Map(data.accounts.map((a) => [a.id, a]));
    const map = new Map<string, { tag: string; expense: number; income: number; count: number }>();
    for (const trn of periodTransactions) {
      if (trn.type === 'TRANSFER' || !trn.tags || trn.tags.length === 0) continue;
      const acc = accMap.get(trn.accountId);
      const val = convertAmount(trn.amount, acc?.currency ?? data.settings.currency, data.settings.currency, data.exchangeRates);
      for (const tg of trn.tags) {
        const cur = map.get(tg) ?? { tag: tg, expense: 0, income: 0, count: 0 };
        if (trn.type === 'EXPENSE') cur.expense += val;
        else cur.income += val;
        cur.count += 1;
        map.set(tg, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.expense + b.income - (a.expense + a.income));
  }, [periodTransactions, data.accounts, data.settings.currency, data.exchangeRates]);

  const fmt = (val: number, showSign = false) =>
    formatMoney(val, data.settings.currency, {
      showDecimals: data.features.showDecimalNumber,
      hideBalance: data.settings.hideBalance,
      showSign,
    });

  const handleExportReport = () => {
    const subset = periodTransactions.filter((trn) => {
      if (trn.type !== chartType) return false;
      if (selectedCategoryId === 'uncategorized') return !trn.categoryId && (!trn.splits || trn.splits.length === 0);
      if (selectedCategoryId) {
        return trn.categoryId === selectedCategoryId || trn.splits?.some((s) => s.categoryId === selectedCategoryId);
      }
      return true;
    });
    const csv = exportTransactionsToCsv(subset, data.accounts, data.categories);
    downloadFile(csv, `ivy-libre-report-${chartType.toLowerCase()}.csv`, 'text/csv;charset=utf-8');
    notify(isDe ? `${subset.length} Zeilen als CSV exportiert` : `Exported ${subset.length} rows to CSV`, 'success');
  };

  const handlePrintPdf = () => {
    generatePrintableFinancialReport(
      periodTransactions,
      data.accounts,
      data.categories,
      data.settings.currency,
      formatPeriodLabel(period, lang),
      {
        exchangeRates: data.exchangeRates,
        hideBalance: data.settings.hideBalance,
        showDecimals: data.features.showDecimalNumber,
        lang,
      }
    );
  };

  const weekdays = isDe ? ['M', 'D', 'M', 'D', 'F', 'S', 'S'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const dipsNegative = timeline.minSimulatedBalance < 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#09090A] dark:text-[#FAFAFC]">
            {t('analytics_title')}
          </h1>
          <p className="text-xs text-[#74747A] mt-0.5">
            {isDe ? 'Netto-Cashflow' : 'Net cashflow'}{' '}
            <span className={`font-mono tabular-nums font-semibold ${stats.net >= 0 ? 'text-[#12B880]' : 'text-[#F53D3D]'}`}>
              {fmt(stats.net, true)}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print">
          <PeriodSelector />
          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] bg-white dark:bg-[#141416] text-[#09090A] dark:text-[#FAFAFC] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#1C1C1F]"
          >
            <Printer className="w-3.5 h-3.5" />
            {isDe ? 'PDF / Drucken' : 'PDF / Print'}
          </button>
          <button
            type="button"
            onClick={handleExportReport}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#EBEBF0] dark:border-[#2A2A2E] bg-white dark:bg-[#141416] text-[#09090A] dark:text-[#FAFAFC] hover:bg-[#EBEBF0]/60 dark:hover:bg-[#1C1C1F]"
          >
            <Download className="w-3.5 h-3.5" />
            {t('export_report')}
          </button>
        </div>
      </div>

      {/* Category Breakdown + 6-Month Cashflow */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">
              {t('category_breakdown')}
            </h2>
            <div className="inline-flex rounded-lg bg-[#EBEBF0]/70 dark:bg-[#1C1C1F] p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setChartType('EXPENSE');
                  setSelectedCategoryId(null);
                }}
                className={`px-3 py-1 rounded-md transition-colors ${
                  chartType === 'EXPENSE'
                    ? 'bg-white dark:bg-[#2E2E33] text-[#F53D3D] shadow-xs'
                    : 'text-[#74747A]'
                }`}
              >
                {t('expenses')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setChartType('INCOME');
                  setSelectedCategoryId(null);
                }}
                className={`px-3 py-1 rounded-md transition-colors ${
                  chartType === 'INCOME'
                    ? 'bg-white dark:bg-[#2E2E33] text-[#12B880] shadow-xs'
                    : 'text-[#74747A]'
                }`}
              >
                {t('income')}
              </button>
            </div>
          </div>

          {breakdown.length === 0 ? (
            <div className="py-16 text-center text-xs text-[#74747A]">
              {isDe
                ? `Keine ${chartType === 'EXPENSE' ? 'Ausgaben' : 'Einnahmen'} in diesem Zeitraum.`
                : `No ${chartType.toLowerCase()} transactions in this period.`}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="relative h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={breakdown}
                      dataKey="amount"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={66}
                      outerRadius={100}
                      paddingAngle={2}
                      stroke="none"
                      onClick={(entry) => {
                        setSelectedCategoryId((prev) => (prev === entry.id ? null : entry.id));
                      }}
                    >
                      {breakdown.map((entry) => (
                        <Cell
                          key={entry.id}
                          fill={entry.color}
                          opacity={selectedCategoryId && selectedCategoryId !== entry.id ? 0.35 : 1}
                          className="cursor-pointer outline-none"
                        />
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
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-[11px] text-[#74747A]">
                    {selectedCategoryId
                      ? breakdown.find((b) => b.id === selectedCategoryId)?.name
                      : isDe
                      ? chartType === 'EXPENSE'
                        ? 'Gesamt Ausgaben'
                        : 'Gesamt Einnahmen'
                      : `Total ${chartType === 'EXPENSE' ? 'Spent' : 'Earned'}`}
                  </span>
                  <span className="text-lg font-extrabold font-mono tabular-nums text-[#09090A] dark:text-[#FAFAFC]">
                    {fmt(
                      selectedCategoryId
                        ? breakdown.find((b) => b.id === selectedCategoryId)?.amount ?? 0
                        : totalAmount
                    )}
                  </span>
                </div>
              </div>

              {selectedCategoryId && onDrilldownToTransactions && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#5C3DF5]/8 border border-[#5C3DF5]/25 text-xs">
                  <span className="font-medium text-[#09090A] dark:text-[#FAFAFC] truncate">
                    {breakdown.find((b) => b.id === selectedCategoryId)?.name}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleDrilldown({
                        categoryId: selectedCategoryId === 'uncategorized' ? 'UNCATEGORIZED' : selectedCategoryId,
                        type: chartType,
                      })
                    }
                    className="inline-flex items-center gap-1 font-bold text-[#5C3DF5] hover:underline shrink-0"
                  >
                    {isDe ? 'Buchungen anzeigen' : 'View transactions'}
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="divide-y divide-[#EBEBF0] dark:divide-[#242428]">
                {breakdown.map((item) => {
                  const pct = totalAmount > 0 ? (item.amount / totalAmount) * 100 : 0;
                  const active = selectedCategoryId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between gap-2 py-2.5 px-2 -mx-2 rounded-lg transition-colors ${
                        active ? 'bg-[#EBEBF0]/70 dark:bg-[#1C1C1F]' : 'hover:bg-[#EBEBF0]/40 dark:hover:bg-[#1C1C1F]/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedCategoryId((prev) => (prev === item.id ? null : item.id))}
                        className="flex-1 flex items-center justify-between gap-3 text-left min-w-0"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0"
                            style={{ backgroundColor: item.color }}
                          >
                            <IvyIcon name={item.icon} className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#09090A] dark:text-[#FAFAFC] truncate">
                              {item.name}
                            </p>
                            <p className="text-[11px] text-[#74747A]">
                              {item.count} {isDe ? (item.count === 1 ? 'Buchung' : 'Buchungen') : item.count === 1 ? 'entry' : 'entries'} ·{' '}
                              {pct.toFixed(1)}%
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-mono tabular-nums font-bold text-[#09090A] dark:text-[#FAFAFC]">
                          {fmt(item.amount)}
                        </span>
                      </button>
                      {onDrilldownToTransactions && (
                        <button
                          type="button"
                          onClick={() =>
                            handleDrilldown({
                              categoryId: item.id === 'uncategorized' ? 'UNCATEGORIZED' : item.id,
                              type: chartType,
                            })
                          }
                          title={isDe ? `Buchungen für "${item.name}" öffnen` : `Open transactions for "${item.name}"`}
                          aria-label={`${isDe ? 'Buchungen für' : 'Transactions for'} ${item.name}`}
                          className="p-1.5 rounded-md text-[#74747A] hover:text-[#5C3DF5] hover:bg-[#5C3DF5]/10 transition-colors shrink-0"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">
              {t('cashflow_6m')} ({monthlyTrend[0]?.label} – {monthlyTrend[monthlyTrend.length - 1]?.label})
            </h2>
            <div className="flex items-center gap-3 text-xs text-[#74747A]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#12B880]" />
                {t('income')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#F53D3D]" />
                {t('expenses')}
              </span>
            </div>
          </div>

          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyTrend} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(116,116,122,0.18)" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#74747A', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#74747A', fontSize: 11 }} axisLine={false} tickLine={false} />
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
                <Bar
                  dataKey="income"
                  name={t('income')}
                  fill="#12B880"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                  className={onDrilldownToTransactions ? 'cursor-pointer' : undefined}
                  onClick={(barData: { payload?: { year?: number; month?: number } }) => {
                    const y = barData?.payload?.year;
                    const m = barData?.payload?.month;
                    if (typeof y === 'number' && typeof m === 'number') {
                      handleDrilldown({ period: { year: y, month: m, mode: 'month' }, type: 'INCOME' });
                    }
                  }}
                />
                <Bar
                  dataKey="expense"
                  name={t('expenses')}
                  fill="#F53D3D"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                  className={onDrilldownToTransactions ? 'cursor-pointer' : undefined}
                  onClick={(barData: { payload?: { year?: number; month?: number } }) => {
                    const y = barData?.payload?.year;
                    const m = barData?.payload?.month;
                    if (typeof y === 'number' && typeof m === 'number') {
                      handleDrilldown({ period: { year: y, month: m, mode: 'month' }, type: 'EXPENSE' });
                    }
                  }}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {onDrilldownToTransactions && (
            <p className="mt-2 text-[11px] text-[#74747A] text-right">
              {isDe ? 'Tipp: Balken anklicken öffnet Monatsbuchungen' : 'Tip: Click any bar to inspect that month’s entries'}
            </p>
          )}

          <div className="mt-5 pt-4 border-t border-[#EBEBF0] dark:border-[#242428] grid grid-cols-3 gap-4 text-xs">
            <div>
              <p className="text-[#74747A]">{t('income')} (6M)</p>
              <p className="mt-1 font-mono tabular-nums font-bold text-sm text-[#12B880]">
                {fmt(monthlyTrend.reduce((s, m) => s + m.income, 0))}
              </p>
            </div>
            <div>
              <p className="text-[#74747A]">{t('expenses')} (6M)</p>
              <p className="mt-1 font-mono tabular-nums font-bold text-sm text-[#09090A] dark:text-[#FAFAFC]">
                {fmt(monthlyTrend.reduce((s, m) => s + m.expense, 0))}
              </p>
            </div>
            <div>
              <p className="text-[#74747A]">{isDe ? 'Sparquote (6M)' : 'Savings Rate (6M)'}</p>
              <p className="mt-1 font-mono tabular-nums font-bold text-sm text-[#5C3DF5]">
                {(() => {
                  const inc = monthlyTrend.reduce((s, m) => s + m.income, 0);
                  const exp = monthlyTrend.reduce((s, m) => s + m.expense, 0);
                  return inc > 0 ? `${Math.round(((inc - exp) / inc) * 100)}%` : '0%';
                })()}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Cashflow Timeline & What-If Simulator */}
      <div className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[#5C3DF5]/12 text-[#5C3DF5] flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">
                {isDe ? 'Cashflow-Prognose & Was-wäre-wenn-Simulator' : 'Cashflow Forecast & What-If Simulator'}
              </h2>
              <p className="text-xs text-[#74747A]">
                {isDe
                  ? 'Simuliere eine geplante Anschaffung gegen deinen Kontostand & alle wiederkehrenden Fixkosten.'
                  : 'Test an unplanned purchase against your projected balance & upcoming recurring bills.'}
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-lg bg-[#EBEBF0]/70 dark:bg-[#1C1C1F] p-0.5 text-xs font-semibold self-start md:self-auto">
            {([30, 90] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setTimelineDays(days)}
                className={`px-3 py-1 rounded-md transition-colors ${
                  timelineDays === days
                    ? 'bg-white dark:bg-[#2E2E33] text-[#09090A] dark:text-[#FAFAFC] shadow-xs'
                    : 'text-[#74747A]'
                }`}
              >
                {days} {isDe ? 'Tage' : 'Days'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center p-3.5 rounded-lg bg-[#FAFAFC] dark:bg-[#09090A] border border-[#EBEBF0] dark:border-[#242428]">
          <div className="md:col-span-5">
            <label className="block text-[11px] font-semibold text-[#74747A] mb-1">
              {isDe
                ? `Was-wäre-wenn Sonderausgabe (${data.settings.currency})`
                : `What-If Extra Expense (${data.settings.currency})`}
            </label>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={3000}
                step={50}
                value={Math.min(3000, whatIfExpense)}
                onChange={(e) => setWhatIfExpense(Number(e.target.value))}
                className="flex-1 accent-[#5C3DF5]"
              />
              <input
                type="number"
                min={0}
                step={10}
                value={whatIfExpense}
                onChange={(e) => setWhatIfExpense(Math.max(0, Number(e.target.value) || 0))}
                className="w-24 px-2.5 py-1.5 rounded-md border border-[#EBEBF0] dark:border-[#2A2A2E] bg-white dark:bg-[#141416] text-xs font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="md:col-span-4">
            <label className="block text-[11px] font-semibold text-[#74747A] mb-1">
              {isDe ? `Zeitpunkt: in ${whatIfDayOffset} Tagen` : `Timing: in ${whatIfDayOffset} days`}
            </label>
            <input
              type="range"
              min={0}
              max={timelineDays}
              step={1}
              value={Math.min(timelineDays, whatIfDayOffset)}
              onChange={(e) => setWhatIfDayOffset(Number(e.target.value))}
              className="w-full accent-[#5C3DF5]"
            />
          </div>

          <div className="md:col-span-3 text-xs flex flex-col items-start md:items-end">
            <span className="text-[#74747A]">{isDe ? 'Tiefststand im Zeitraum' : 'Lowest projected balance'}</span>
            <span
              className={`font-mono tabular-nums font-extrabold text-sm mt-0.5 ${
                dipsNegative ? 'text-[#F53D3D]' : 'text-[#12B880]'
              }`}
            >
              {fmt(timeline.minSimulatedBalance)}
            </span>
          </div>
        </div>

        {dipsNegative && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#F53D3D]/10 border border-[#F53D3D]/30 text-xs text-[#F53D3D] font-medium">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {isDe
                ? `Achtung: Mit dieser Simulation rutscht dein projizierter Kontostand auf ${fmt(timeline.minSimulatedBalance)} ins Minus.`
                : `Warning: Under this simulation your projected balance dips below zero (${fmt(timeline.minSimulatedBalance)}).`}
            </span>
          </div>
        )}

        <div className="h-[220px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={timeline.points} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
              <defs>
                <linearGradient id="simFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#12B880" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#12B880" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(116,116,122,0.18)" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: '#74747A', fontSize: 11 }}
                interval={timelineDays === 30 ? 4 : 11}
                axisLine={false}
                tickLine={false}
              />
              <YAxis tick={{ fill: '#74747A', fontSize: 11 }} axisLine={false} tickLine={false} />
              <ReferenceLine y={0} stroke="#F53D3D" strokeDasharray="4 4" />
              <Tooltip
                formatter={(val: number, name: string) => [fmt(val), name]}
                contentStyle={{
                  backgroundColor: '#141416',
                  border: '1px solid #2A2A2E',
                  borderRadius: '8px',
                  fontSize: '12px',
                  color: '#FAFAFC',
                }}
                itemStyle={{ color: '#FAFAFC' }}
              />
              <Area
                type="monotone"
                dataKey="balance"
                name={isDe ? 'Basis-Prognose' : 'Baseline Forecast'}
                stroke="#5C3DF5"
                strokeWidth={2}
                strokeDasharray={whatIfExpense > 0 ? '4 4' : undefined}
                fill="none"
              />
              <Area
                type="monotone"
                dataKey="simulatedBalance"
                name={isDe ? 'Mit Simulation' : 'Simulated Balance'}
                stroke={dipsNegative ? '#F53D3D' : '#12B880'}
                strokeWidth={2.5}
                fill="url(#simFill)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Row 2: Net Worth AreaChart + Monthly Spending Heatmap */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5">
          <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC] mb-4">{t('net_worth_trend')}</h2>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={netWorthTrend} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="netWorthFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#5C3DF5" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#5C3DF5" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(116,116,122,0.18)" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#74747A', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#74747A', fontSize: 11 }} axisLine={false} tickLine={false} />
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
                <Area
                  type="monotone"
                  dataKey="netWorth"
                  name={t('total_balance')}
                  stroke="#5C3DF5"
                  strokeWidth={2.5}
                  fill="url(#netWorthFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC]">{t('spending_heatmap')}</h2>
            <span className="text-[11px] font-medium text-[#74747A]">{heatmapMonthLabel}</span>
          </div>
          <div className="grid grid-cols-7 gap-1.5 text-[10px] font-mono text-[#74747A] mb-1.5 text-center">
            {weekdays.map((wd, idx) => (
              <span key={idx}>{wd}</span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: heatmapDays.firstWeekday }).map((_, i) => (
              <div key={`pad-${i}`} className="h-8 rounded-md" />
            ))}
            {heatmapDays.cells.map((c) => {
              const bgClass =
                c.spent === 0
                  ? 'bg-[#EBEBF0]/60 dark:bg-[#1C1C1F] text-[#74747A]'
                  : c.ratio < 0.25
                  ? 'bg-[#5C3DF5]/20 text-[#5C3DF5]'
                  : c.ratio < 0.6
                  ? 'bg-[#5C3DF5]/50 text-white'
                  : 'bg-[#F53D3D]/85 text-white';
              return (
                <div
                  key={c.day}
                  title={`${isDe ? 'Tag' : 'Day'} ${c.day}: ${fmt(c.spent)}`}
                  className={`h-8 rounded-md flex items-center justify-center text-[11px] font-mono tabular-nums font-semibold ${bgClass}`}
                >
                  {c.day}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tag & Tax Summary Table */}
      {tagSummary.length > 0 && (
        <div className="surface-card rounded-xl border border-[#EBEBF0] dark:border-[#242428] bg-white dark:bg-[#141416] p-5">
          <h2 className="text-sm font-bold text-[#09090A] dark:text-[#FAFAFC] mb-3">
            {isDe ? `Tags & Steuer-Übersicht (${tagSummary.length})` : `Tags & Tax Summary (${tagSummary.length})`}
          </h2>
          <div className="divide-y divide-[#EBEBF0] dark:divide-[#242428] text-xs">
            {tagSummary.map((row) => (
              <button
                key={row.tag}
                type="button"
                onClick={() => handleDrilldown({ tag: row.tag })}
                className="w-full py-2.5 px-2 -mx-2 rounded-lg flex items-center justify-between gap-3 text-left hover:bg-[#EBEBF0]/40 dark:hover:bg-[#1C1C1F]/60 transition-colors group"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-[#5C3DF5] group-hover:underline">#{row.tag}</span>
                  <span className="text-[#74747A]">({row.count})</span>
                </div>
                <div className="flex items-center gap-3 font-mono tabular-nums font-semibold">
                  {row.income > 0 && <span className="text-[#12B880]">+{fmt(row.income)}</span>}
                  {row.expense > 0 && <span className="text-[#09090A] dark:text-[#FAFAFC]">-{fmt(row.expense)}</span>}
                  {onDrilldownToTransactions && (
                    <ArrowUpRight className="w-3.5 h-3.5 text-[#74747A] group-hover:text-[#5C3DF5]" />
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
