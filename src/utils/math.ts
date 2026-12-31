import type { ExchangeRate, TimePeriod, Transaction, Account, Loan, LoanRecord, Budget, PlannedPaymentRule, IntervalType, Category } from '../types';

export function convertAmount(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  exchangeRates: ExchangeRate[]
): number {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) return amount;

  const direct = exchangeRates.find(
    (r) => r.baseCurrency.toUpperCase() === from && r.currency.toUpperCase() === to
  );
  if (direct && direct.rate > 0) return amount * direct.rate;

  const inverse = exchangeRates.find(
    (r) => r.baseCurrency.toUpperCase() === to && r.currency.toUpperCase() === from
  );
  if (inverse && inverse.rate > 0) return amount / inverse.rate;

  // Pivot through EUR (default remote feed currency in Ivy Libre)
  const eurToFrom = exchangeRates.find(
    (r) => r.baseCurrency.toUpperCase() === 'EUR' && r.currency.toUpperCase() === from
  );
  const eurToTo = exchangeRates.find(
    (r) => r.baseCurrency.toUpperCase() === 'EUR' && r.currency.toUpperCase() === to
  );
  const fromInEur = from === 'EUR' ? amount : eurToFrom && eurToFrom.rate > 0 ? amount / eurToFrom.rate : null;
  if (fromInEur !== null) {
    if (to === 'EUR') return fromInEur;
    if (eurToTo && eurToTo.rate > 0) return fromInEur * eurToTo.rate;
  }

  return amount;
}

export function isTransactionInPeriod(trn: Transaction, period: TimePeriod, startDayOfMonth = 1): boolean {
  if (period.mode === 'all') return true;
  const date = new Date(trn.dateTime);
  if (Number.isNaN(date.getTime())) return false;

  if (period.mode === 'year') {
    return date.getFullYear() === period.year;
  }

  // Monthly range honoring custom startDayOfMonth
  const day = Math.min(Math.max(1, startDayOfMonth), 28);
  const start = new Date(period.year, period.month, day, 0, 0, 0, 0);
  const end = new Date(period.year, period.month + 1, day, 0, 0, 0, 0);
  return date >= start && date < end;
}

export function getPreviousPeriod(period: TimePeriod): TimePeriod {
  if (period.mode === 'year') {
    return { ...period, year: period.year - 1 };
  }
  const d = new Date(period.year, period.month - 1, 1);
  return { month: d.getMonth(), year: d.getFullYear(), mode: period.mode };
}

export function getInitialActivePeriod(startDayOfMonth = 1, now = new Date()): TimePeriod {
  const day = Math.min(Math.max(1, startDayOfMonth || 1), 28);
  if (now.getDate() < day) {
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return { month: prev.getMonth(), year: prev.getFullYear(), mode: 'month' };
  }
  return { month: now.getMonth(), year: now.getFullYear(), mode: 'month' };
}

export function computeAccountBalance(accountId: string, transactions: Transaction[]): number {
  let balance = 0;
  for (const t of transactions) {
    if (t.type === 'INCOME' && t.accountId === accountId) {
      balance += t.amount;
    } else if (t.type === 'EXPENSE' && t.accountId === accountId) {
      balance -= t.amount;
    } else if (t.type === 'TRANSFER') {
      if (t.accountId === accountId) {
        balance -= t.amount;
      }
      if (t.toAccountId === accountId) {
        balance += t.toAmount ?? t.amount;
      }
    }
  }
  return balance;
}

export function computeBalanceAdjustment(
  currentBalance: number,
  actualBalance: number
): { diff: number; type: 'INCOME' | 'EXPENSE' | null; amount: number } {
  const diff = Math.round((actualBalance - currentBalance) * 100) / 100;
  if (!Number.isFinite(diff) || Math.abs(diff) < 0.01) {
    return { diff: 0, type: null, amount: 0 };
  }
  return {
    diff,
    type: diff > 0 ? 'INCOME' : 'EXPENSE',
    amount: Math.round(Math.abs(diff) * 100) / 100,
  };
}

export function computeWalletBalance(
  accounts: Account[],
  transactions: Transaction[],
  baseCurrency: string,
  exchangeRates: ExchangeRate[],
  includeExcluded = false
): number {
  let total = 0;
  for (const acc of accounts) {
    if (!includeExcluded && !acc.includeInBalance) continue;
    const accBal = computeAccountBalance(acc.id, transactions);
    total += convertAmount(accBal, acc.currency, baseCurrency, exchangeRates);
  }
  return total;
}

export function computePeriodStats(
  transactions: Transaction[],
  accounts: Account[],
  baseCurrency: string,
  exchangeRates: ExchangeRate[],
  accountFilterId?: string
): { income: number; expense: number; incomeCount: number; expenseCount: number; net: number } {
  const accMap = new Map(accounts.map((a) => [a.id, a]));
  let income = 0;
  let expense = 0;
  let incomeCount = 0;
  let expenseCount = 0;

  for (const t of transactions) {
    if (accountFilterId && t.accountId !== accountFilterId && t.toAccountId !== accountFilterId) continue;
    const acc = accMap.get(t.accountId);
    const currency = acc?.currency ?? baseCurrency;

    if (t.type === 'INCOME') {
      if (accountFilterId && t.accountId !== accountFilterId) continue;
      income += convertAmount(t.amount, currency, baseCurrency, exchangeRates);
      incomeCount++;
    } else if (t.type === 'EXPENSE') {
      if (accountFilterId && t.accountId !== accountFilterId) continue;
      expense += convertAmount(t.amount, currency, baseCurrency, exchangeRates);
      expenseCount++;
    }
  }

  return { income, expense, incomeCount, expenseCount, net: income - expense };
}

export function getTransactionCategoryParts(t: Transaction): { categoryId?: string; amount: number }[] {
  if (t.splits && t.splits.length > 0) {
    return t.splits
      .filter((s) => s.amount > 0)
      .map((s) => ({ categoryId: s.categoryId, amount: s.amount }));
  }
  return [{ categoryId: t.categoryId, amount: t.amount }];
}

export function computeBudgetSpent(
  budget: Budget,
  periodTransactions: Transaction[],
  accounts: Account[],
  baseCurrency: string,
  exchangeRates: ExchangeRate[]
): number {
  const accMap = new Map(accounts.map((a) => [a.id, a]));
  let spent = 0;
  for (const t of periodTransactions) {
    if (t.type !== 'EXPENSE') continue;
    if (budget.accountIds.length > 0 && !budget.accountIds.includes(t.accountId)) {
      continue;
    }
    const acc = accMap.get(t.accountId);
    const currency = acc?.currency ?? baseCurrency;

    for (const part of getTransactionCategoryParts(t)) {
      if (budget.categoryIds.length > 0 && (!part.categoryId || !budget.categoryIds.includes(part.categoryId))) {
        continue;
      }
      spent += convertAmount(part.amount, currency, baseCurrency, exchangeRates);
    }
  }
  return spent;
}

export interface BudgetStatusSummary {
  spent: number;
  rolloverAdded: number;
  effectiveLimit: number;
  remaining: number;
  pct: number;
  status: 'ok' | 'warning' | 'over';
  dailyAllowance: number;
}

export function computeBudgetWithRollover(params: {
  budget: Budget;
  allTransactions: Transaction[];
  periodTransactions: Transaction[];
  period: TimePeriod;
  startDayOfMonth: number;
  accounts: Account[];
  baseCurrency: string;
  exchangeRates: ExchangeRate[];
}): BudgetStatusSummary {
  const { budget, allTransactions, periodTransactions, period, startDayOfMonth, accounts, baseCurrency, exchangeRates } = params;
  const spent = computeBudgetSpent(budget, periodTransactions, accounts, baseCurrency, exchangeRates);

  let rolloverAdded = 0;
  if (budget.rolloverEnabled && period.mode === 'month') {
    const prevPeriod = getPreviousPeriod(period);
    const day = Math.min(Math.max(1, startDayOfMonth || 1), 28);
    const currentCycleStart = new Date(period.year, period.month, day, 0, 0, 0, 0);
    const prevTxs = allTransactions.filter((t) => isTransactionInPeriod(t, prevPeriod, startDayOfMonth));
    const hasHistoryBeforeCurrentCycle = allTransactions.some((t) => {
      const dt = new Date(t.dateTime);
      return !Number.isNaN(dt.getTime()) && dt < currentCycleStart;
    });
    if (prevTxs.length > 0 || hasHistoryBeforeCurrentCycle) {
      const prevSpent = computeBudgetSpent(budget, prevTxs, accounts, baseCurrency, exchangeRates);
      rolloverAdded = Math.max(0, Math.round((budget.amount - prevSpent) * 100) / 100);
    }
  }

  const effectiveLimit = budget.amount + rolloverAdded;
  const remaining = effectiveLimit - spent;
  const pct = effectiveLimit > 0 ? (spent / effectiveLimit) * 100 : 0;
  const warnThreshold = budget.warnThresholdPct ?? 80;
  const status: 'ok' | 'warning' | 'over' = pct > 100 ? 'over' : pct >= warnThreshold ? 'warning' : 'ok';

  // Compute remaining days accurately for current, past, and future monthly cycles
  const now = new Date();
  const day = Math.min(Math.max(1, startDayOfMonth || 1), 28);
  const cycleStart = new Date(period.year, period.month, day, 0, 0, 0, 0);
  const cycleEnd = new Date(period.year, period.month + 1, day, 0, 0, 0, 0);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  let dailyAllowance = 0;
  if (period.mode === 'month' && remaining > 0 && cycleEnd > todayStart) {
    const effectiveStart = cycleStart > todayStart ? cycleStart : todayStart;
    const daysLeft = Math.max(1, Math.ceil((cycleEnd.getTime() - effectiveStart.getTime()) / (1000 * 60 * 60 * 24)));
    dailyAllowance = remaining / daysLeft;
  }

  return { spent, rolloverAdded, effectiveLimit, remaining, pct, status, dailyAllowance };
}

export function determineBudgetType(categoriesCount: number): string {
  if (categoriesCount === 0) return 'Total Budget';
  if (categoriesCount === 1) return 'Category Budget';
  return `Multi-Category (${categoriesCount})`;
}

export function computeLoanTotals(
  loan: Loan,
  records: LoanRecord[],
  accounts: Account[] = [],
  fallbackCurrency = 'EUR',
  exchangeRates: ExchangeRate[] = []
): {
  principal: number;
  paid: number;
  remaining: number;
  interestPaid: number;
  progress: number;
} {
  const accMap = new Map(accounts.map((a) => [a.id, a]));
  const loanCurrency = (loan.accountId ? accMap.get(loan.accountId)?.currency : undefined) ?? fallbackCurrency;
  const loanRecs = records.filter((r) => r.loanId === loan.id);
  let principal = loan.amount;
  let paid = 0;
  let interestPaid = 0;

  for (const r of loanRecs) {
    const recCurrency = (r.accountId ? accMap.get(r.accountId)?.currency : undefined) ?? loanCurrency;
    const amt =
      accounts.length > 0 && recCurrency !== loanCurrency
        ? convertAmount(r.amount, recCurrency, loanCurrency, exchangeRates)
        : r.amount;

    if (r.interest) {
      interestPaid += amt;
    } else if (r.loanRecordType === 'INCREASE') {
      principal += amt;
    } else {
      paid += amt;
    }
  }

  const remaining = Math.max(0, principal - paid);
  const progress = principal > 0 ? Math.min(100, (paid / principal) * 100) : 0;
  return { principal, paid, remaining, interestPaid, progress };
}

/**
 * Safely advance an ISO date by N days/weeks/months/years without month-end overflow
 * (e.g. Jan 31 + 1 month -> Feb 28/29 instead of Mar 3).
 */
export function advanceDate(dateIso: string, intervalN: number, intervalType: IntervalType): string {
  const d = new Date(dateIso);
  const n = Math.max(1, intervalN || 1);
  if (intervalType === 'DAY') {
    d.setDate(d.getDate() + n);
  } else if (intervalType === 'WEEK') {
    d.setDate(d.getDate() + n * 7);
  } else if (intervalType === 'MONTH') {
    const origDay = d.getDate();
    const targetMonthIndex = d.getMonth() + n;
    const targetYear = d.getFullYear() + Math.floor(targetMonthIndex / 12);
    const normMonth = ((targetMonthIndex % 12) + 12) % 12;
    const lastDayOfTargetMonth = new Date(targetYear, normMonth + 1, 0).getDate();
    d.setFullYear(targetYear, normMonth, Math.min(origDay, lastDayOfTargetMonth));
  } else if (intervalType === 'YEAR') {
    const origDay = d.getDate();
    const targetYear = d.getFullYear() + n;
    const month = d.getMonth();
    const lastDayOfTargetMonth = new Date(targetYear, month + 1, 0).getDate();
    d.setFullYear(targetYear, month, Math.min(origDay, lastDayOfTargetMonth));
  }
  return d.toISOString();
}

/**
 * Compare calendar dates so a payment due *today* is 'upcoming' (not 'overdue' after 09:00).
 */
export function getPlannedStatus(rule: PlannedPaymentRule): 'overdue' | 'upcoming' | 'later' {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const due = new Date(rule.startDate);
  const dueDayStart = new Date(due.getFullYear(), due.getMonth(), due.getDate(), 0, 0, 0, 0);
  const diffDays = (dueDayStart.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24);
  if (diffDays < 0) return 'overdue';
  if (diffDays <= 7) return 'upcoming';
  return 'later';
}

export interface CashflowForecast {
  totalBalance: number;
  reservedInGoals: number;
  pendingPlannedExpenses: number;
  expectedPlannedIncome: number;
  safeToSpend: number;
  safeToSpendNoIncome: number;
  dailyBudget: number;
  daysRemaining: number;
  cycleEndDate: string;
}

export function computeCashflowForecast(params: {
  accounts: Account[];
  transactions: Transaction[];
  savingGoals: { savedAmount: number; accountId?: string }[];
  plannedRules: PlannedPaymentRule[];
  baseCurrency: string;
  exchangeRates: ExchangeRate[];
  startDayOfMonth: number;
}): CashflowForecast {
  const { accounts, transactions, savingGoals, plannedRules, baseCurrency, exchangeRates, startDayOfMonth } = params;
  const accMap = new Map(accounts.map((a) => [a.id, a]));
  const totalBalance = computeWalletBalance(accounts, transactions, baseCurrency, exchangeRates);

  // Convert each saving pot from its linked account's currency into baseCurrency (skip excluded accounts)
  const reservedInGoals = savingGoals.reduce((sum, g) => {
    const acc = g.accountId ? accMap.get(g.accountId) : undefined;
    if (acc && !acc.includeInBalance) return sum;
    const val = convertAmount(Math.max(0, g.savedAmount), acc?.currency ?? baseCurrency, baseCurrency, exchangeRates);
    return sum + val;
  }, 0);

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const day = Math.min(Math.max(1, startDayOfMonth || 1), 28);

  let cycleEnd = new Date(now.getFullYear(), now.getMonth(), day, 0, 0, 0, 0);
  if (cycleEnd <= todayStart) {
    cycleEnd = new Date(now.getFullYear(), now.getMonth() + 1, day, 0, 0, 0, 0);
  }
  const daysRemaining = Math.max(1, Math.ceil((cycleEnd.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24)));

  let pendingPlannedExpenses = 0;
  let expectedPlannedIncome = 0;

  for (const rule of plannedRules) {
    const acc = accMap.get(rule.accountId);
    if (acc && !acc.includeInBalance) continue;
    const val = convertAmount(rule.amount, acc?.currency ?? baseCurrency, baseCurrency, exchangeRates);
    let cursor = new Date(rule.startDate);
    if (Number.isNaN(cursor.getTime())) continue;

    let guard = 0;
    while (cursor < cycleEnd && guard < 60) {
      guard++;
      if (rule.type === 'EXPENSE') pendingPlannedExpenses += val;
      else if (rule.type === 'INCOME') expectedPlannedIncome += val;
      if (rule.oneTime) break;
      cursor = new Date(advanceDate(cursor.toISOString(), rule.intervalN, rule.intervalType));
    }
  }

  const safeToSpendNoIncome = totalBalance - reservedInGoals - pendingPlannedExpenses;
  const safeToSpend = safeToSpendNoIncome + expectedPlannedIncome;
  const dailyBudget = Math.max(0, safeToSpendNoIncome) / daysRemaining;

  return {
    totalBalance,
    reservedInGoals,
    pendingPlannedExpenses,
    expectedPlannedIncome,
    safeToSpend,
    safeToSpendNoIncome,
    dailyBudget,
    daysRemaining,
    cycleEndDate: cycleEnd.toISOString(),
  };
}

export interface TimelinePoint {
  dateKey: string;
  label: string;
  balance: number;
  simulatedBalance: number;
  availableAfterGoals: number;
  events: string[];
}

/**
 * Interactive 30/90-day Cashflow Timeline + What-If Simulator.
 */
export function computeCashflowTimeline(params: {
  accounts: Account[];
  transactions: Transaction[];
  savingGoals: { savedAmount: number; accountId?: string }[];
  plannedRules: PlannedPaymentRule[];
  baseCurrency: string;
  exchangeRates: ExchangeRate[];
  days: number;
  whatIfExpense?: number;
  whatIfDayOffset?: number;
}): { points: TimelinePoint[]; minBalance: number; minSimulatedBalance: number } {
  const {
    accounts,
    transactions,
    savingGoals,
    plannedRules,
    baseCurrency,
    exchangeRates,
    days,
    whatIfExpense = 0,
    whatIfDayOffset = 0,
  } = params;

  const accMap = new Map(accounts.map((a) => [a.id, a]));
  const startBalance = computeWalletBalance(accounts, transactions, baseCurrency, exchangeRates);
  const reservedInGoals = savingGoals.reduce((sum, g) => {
    const acc = g.accountId ? accMap.get(g.accountId) : undefined;
    if (acc && !acc.includeInBalance) return sum;
    return sum + convertAmount(Math.max(0, g.savedAmount), acc?.currency ?? baseCurrency, baseCurrency, exchangeRates);
  }, 0);

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const endLimit = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 23, 59, 59, 999);

  // Map day index -> delta + labels
  const dayDeltas = new Map<number, { delta: number; events: string[] }>();

  for (const rule of plannedRules) {
    const acc = accMap.get(rule.accountId);
    if (acc && !acc.includeInBalance) continue;
    const val = convertAmount(rule.amount, acc?.currency ?? baseCurrency, baseCurrency, exchangeRates);
    let cursor = new Date(rule.startDate);
    if (Number.isNaN(cursor.getTime())) continue;

    let guard = 0;
    while (cursor <= endLimit && guard < 120) {
      guard++;
      const cursorDay = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), 0, 0, 0, 0);
      const offset = Math.max(0, Math.round((cursorDay.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24)));
      if (offset <= days) {
        const entry = dayDeltas.get(offset) ?? { delta: 0, events: [] };
        if (rule.type === 'EXPENSE') {
          entry.delta -= val;
          entry.events.push(`-${rule.title || 'Bill'}`);
        } else if (rule.type === 'INCOME') {
          entry.delta += val;
          entry.events.push(`+${rule.title || 'Income'}`);
        }
        dayDeltas.set(offset, entry);
      }
      if (rule.oneTime) break;
      cursor = new Date(advanceDate(cursor.toISOString(), rule.intervalN, rule.intervalType));
    }
  }

  let running = startBalance;
  let minBalance = startBalance;
  let minSimulatedBalance = startBalance;
  const points: TimelinePoint[] = [];

  for (let i = 0; i <= days; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, 0, 0, 0, 0);
    const localDateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const entry = dayDeltas.get(i);
    if (entry) running += entry.delta;
    const simOffsetApplied = i >= whatIfDayOffset ? whatIfExpense : 0;
    const simBal = running - simOffsetApplied;
    minBalance = Math.min(minBalance, running);
    minSimulatedBalance = Math.min(minSimulatedBalance, simBal);

    points.push({
      dateKey: localDateKey,
      label: d.toLocaleDateString(undefined, { day: '2-digit', month: 'short' }),
      balance: Math.round(running * 100) / 100,
      simulatedBalance: Math.round(simBal * 100) / 100,
      availableAfterGoals: Math.round((simBal - reservedInGoals) * 100) / 100,
      events: entry?.events ?? [],
    });
  }

  return { points, minBalance, minSimulatedBalance };
}

export interface SpendingAnomaly {
  id: string;
  kind: 'duplicate' | 'spike';
  title: string;
  detail: string;
  amount: number;
  transactionId?: string;
}

/**
 * Detect potential duplicate charges (same merchant & amount within 48h)
 * and unusual category spending spikes compared to the 3-month rolling average.
 */
export function detectSpendingAnomalies(params: {
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  baseCurrency: string;
  exchangeRates: ExchangeRate[];
}): SpendingAnomaly[] {
  const { transactions, accounts, categories, baseCurrency, exchangeRates } = params;
  const accMap = new Map(accounts.map((a) => [a.id, a]));
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const anomalies: SpendingAnomaly[] = [];

  // 1. Potential duplicate expenses in the last 45 days (same title + same amount within 48h)
  const now = Date.now();
  const recentExpenses = transactions
    .filter((t) => t.type === 'EXPENSE' && now - new Date(t.dateTime).getTime() <= 45 * 24 * 60 * 60 * 1000)
    .sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime());

  const seenPairs = new Set<string>();
  for (let i = 0; i < recentExpenses.length; i++) {
    const a = recentExpenses[i];
    const titleA = (a.title ?? '').trim().toLowerCase();
    if (!titleA) continue;
    for (let j = i + 1; j < recentExpenses.length; j++) {
      const b = recentExpenses[j];
      const diffHours = Math.abs(new Date(a.dateTime).getTime() - new Date(b.dateTime).getTime()) / (1000 * 60 * 60);
      if (diffHours > 48) break;
      if (
        a.accountId === b.accountId &&
        Math.abs(a.amount - b.amount) < 0.01 &&
        (b.title ?? '').trim().toLowerCase() === titleA
      ) {
        const pairKey = `${titleA}|${Math.round(a.amount * 100)}|${a.dateTime.slice(0, 10)}`;
        if (!seenPairs.has(pairKey)) {
          seenPairs.add(pairKey);
          const acc = accMap.get(a.accountId);
          anomalies.push({
            id: `dup-${a.id}`,
            kind: 'duplicate',
            title: a.title || 'Duplicate charge',
            detail: `${a.dateTime.slice(0, 10)} (${Math.round(diffHours)}h apart)`,
            amount: convertAmount(a.amount, acc?.currency ?? baseCurrency, baseCurrency, exchangeRates),
            transactionId: a.id,
          });
        }
      }
    }
  }

  // 2. Category spike: current calendar month vs average of previous 3 months
  const currentDate = new Date();
  const curYear = currentDate.getFullYear();
  const curMonth = currentDate.getMonth();

  const curCatTotals = new Map<string, number>();
  const histCatTotals = new Map<string, Map<string, number>>();

  for (const t of transactions) {
    if (t.type !== 'EXPENSE') continue;
    const d = new Date(t.dateTime);
    if (Number.isNaN(d.getTime())) continue;
    const monthsAgo = (curYear - d.getFullYear()) * 12 + (curMonth - d.getMonth());
    if (monthsAgo < 0 || monthsAgo > 3) continue;

    const acc = accMap.get(t.accountId);
    const cur = acc?.currency ?? baseCurrency;

    for (const part of getTransactionCategoryParts(t)) {
      if (!part.categoryId) continue;
      const val = convertAmount(part.amount, cur, baseCurrency, exchangeRates);
      if (monthsAgo === 0) {
        curCatTotals.set(part.categoryId, (curCatTotals.get(part.categoryId) ?? 0) + val);
      } else {
        const mKey = `${d.getFullYear()}-${d.getMonth()}`;
        const mMap = histCatTotals.get(part.categoryId) ?? new Map<string, number>();
        mMap.set(mKey, (mMap.get(mKey) ?? 0) + val);
        histCatTotals.set(part.categoryId, mMap);
      }
    }
  }

  for (const [catId, curTotal] of curCatTotals.entries()) {
    const mMap = histCatTotals.get(catId);
    if (!mMap || mMap.size === 0) continue;
    const histSum = Array.from(mMap.values()).reduce((s, v) => s + v, 0);
    const avg = histSum / mMap.size;
    if (avg >= 25 && curTotal > avg * 1.45 && curTotal - avg >= 35) {
      const pctAbove = Math.round(((curTotal - avg) / avg) * 100);
      const cat = catMap.get(catId);
      anomalies.push({
        id: `spike-${catId}`,
        kind: 'spike',
        title: cat?.name ?? 'Category',
        detail: `+${pctAbove}% vs Ø (${Math.round(avg)} ${baseCurrency})`,
        amount: curTotal,
      });
    }
  }

  return anomalies.slice(0, 5);
}

export function computeSavingGoalMonthlyPlan(targetAmount: number, savedAmount: number, targetDate?: string): {
  remaining: number;
  progress: number;
  monthsLeft: number | null;
  monthlyRecommended: number | null;
} {
  const remaining = Math.max(0, targetAmount - savedAmount);
  const progress = targetAmount > 0 ? Math.min(100, Math.max(0, (savedAmount / targetAmount) * 100)) : 100;
  if (!targetDate || remaining <= 0) {
    return { remaining, progress, monthsLeft: null, monthlyRecommended: null };
  }
  const now = new Date();
  const target = new Date(targetDate);
  if (Number.isNaN(target.getTime())) {
    return { remaining, progress, monthsLeft: null, monthlyRecommended: null };
  }
  const diffDays = Math.max(1, (target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  const monthsLeft = Math.max(1, Math.ceil(diffDays / 30.4375));
  return {
    remaining,
    progress,
    monthsLeft,
    monthlyRecommended: Math.round((remaining / monthsLeft) * 100) / 100,
  };
}

/**
 * Safely evaluate simple arithmetic expressions like "45 + 12.50" or "120 / 3"
 * so users can calculate amounts directly inside the transaction entry modal.
 */
function normalizeMathNumberToken(raw: string): string {
  const hasDot = raw.includes('.');
  const hasComma = raw.includes(',');
  if (hasDot && hasComma) {
    return raw.lastIndexOf(',') > raw.lastIndexOf('.')
      ? raw.replace(/\./g, '').replace(',', '.')
      : raw.replace(/,/g, '');
  }
  if (hasComma) {
    const parts = raw.split(',');
    return parts.length > 2 ? parts.join('') : raw.replace(',', '.');
  }
  if (hasDot) {
    const parts = raw.split('.');
    if (parts.length > 2) return parts.join('');
  }
  return raw;
}

export function evaluateMathExpression(expr: string): number | null {
  const normalized = expr.replace(/['’]/g, '').replace(/\d[\d.,]*/g, normalizeMathNumberToken);
  const cleaned = normalized.replace(/[^0-9+\-*/().\s]/g, '').trim();
  if (!cleaned) return null;
  if (/^\d+(\.\d+)?$/.test(cleaned)) {
    const num = parseFloat(cleaned);
    return Number.isFinite(num) ? num : null;
  }
  try {
    const tokens = cleaned.match(/\d+(\.\d+)?|[+\-*/()]/g);
    if (!tokens) return null;
    const output: number[] = [];
    const ops: string[] = [];
    const prec: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2 };
    const applyOp = () => {
      const op = ops.pop();
      const b = output.pop();
      const a = output.pop();
      if (op === undefined || a === undefined || b === undefined) return false;
      if (op === '+') output.push(a + b);
      else if (op === '-') output.push(a - b);
      else if (op === '*') output.push(a * b);
      else if (op === '/') {
        if (b === 0) return false;
        output.push(a / b);
      }
      return true;
    };

    for (const token of tokens) {
      if (/^\d/.test(token)) {
        output.push(parseFloat(token));
      } else if (token === '(') {
        ops.push(token);
      } else if (token === ')') {
        while (ops.length && ops[ops.length - 1] !== '(') {
          if (!applyOp()) return null;
        }
        ops.pop();
      } else if (token in prec) {
        while (ops.length && ops[ops.length - 1] !== '(' && (prec[ops[ops.length - 1]] ?? 0) >= prec[token]) {
          if (!applyOp()) return null;
        }
        ops.push(token);
      }
    }
    while (ops.length) {
      if (!applyOp()) return null;
    }
    const result = output[0];
    return output.length === 1 && Number.isFinite(result) && result >= 0 ? Math.round(result * 100) / 100 : null;
  } catch {
    return null;
  }
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}
