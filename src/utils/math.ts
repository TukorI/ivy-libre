import type { ExchangeRate, TimePeriod, Transaction, Account, Loan, LoanRecord, Budget, PlannedPaymentRule, IntervalType } from '../types';

export function convertAmount(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  exchangeRates: ExchangeRate[]
): number {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) return amount;

  // Direct rate: baseCurrency === to, currency === from (Ivy stores 1 base = rate currency)
  // Actually support both directions cleanly via EUR pivot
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

export function determineBudgetType(categoriesCount: number): string {
  if (categoriesCount === 0) return 'Total Budget';
  if (categoriesCount === 1) return 'Category Budget';
  return `Multi-Category (${categoriesCount})`;
}

export function computeLoanTotals(loan: Loan, records: LoanRecord[]): {
  principal: number;
  paid: number;
  remaining: number;
  interestPaid: number;
  progress: number;
} {
  const loanRecs = records.filter((r) => r.loanId === loan.id);
  let principal = loan.amount;
  let paid = 0;
  let interestPaid = 0;

  for (const r of loanRecs) {
    if (r.interest) {
      interestPaid += r.amount;
    } else if (r.loanRecordType === 'INCREASE') {
      principal += r.amount;
    } else {
      paid += r.amount;
    }
  }

  const remaining = Math.max(0, principal - paid);
  const progress = principal > 0 ? Math.min(100, (paid / principal) * 100) : 0;
  return { principal, paid, remaining, interestPaid, progress };
}

export function advanceDate(dateIso: string, intervalN: number, intervalType: IntervalType): string {
  const d = new Date(dateIso);
  const n = Math.max(1, intervalN || 1);
  if (intervalType === 'DAY') d.setDate(d.getDate() + n);
  else if (intervalType === 'WEEK') d.setDate(d.getDate() + n * 7);
  else if (intervalType === 'MONTH') d.setMonth(d.getMonth() + n);
  else if (intervalType === 'YEAR') d.setFullYear(d.getFullYear() + n);
  return d.toISOString();
}

export function getPlannedStatus(rule: PlannedPaymentRule): 'overdue' | 'upcoming' | 'later' {
  const now = new Date();
  const due = new Date(rule.startDate);
  const diffDays = (due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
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
  savingGoals: { savedAmount: number }[];
  plannedRules: PlannedPaymentRule[];
  baseCurrency: string;
  exchangeRates: ExchangeRate[];
  startDayOfMonth: number;
}): CashflowForecast {
  const { accounts, transactions, savingGoals, plannedRules, baseCurrency, exchangeRates, startDayOfMonth } = params;
  const totalBalance = computeWalletBalance(accounts, transactions, baseCurrency, exchangeRates);
  const reservedInGoals = savingGoals.reduce((sum, g) => sum + Math.max(0, g.savedAmount), 0);

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const day = Math.min(Math.max(1, startDayOfMonth || 1), 28);

  let cycleEnd = new Date(now.getFullYear(), now.getMonth(), day, 0, 0, 0, 0);
  if (cycleEnd <= todayStart) {
    cycleEnd = new Date(now.getFullYear(), now.getMonth() + 1, day, 0, 0, 0, 0);
  }
  const daysRemaining = Math.max(1, Math.ceil((cycleEnd.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24)));

  const accMap = new Map(accounts.map((a) => [a.id, a]));
  let pendingPlannedExpenses = 0;
  let expectedPlannedIncome = 0;

  for (const rule of plannedRules) {
    const acc = accMap.get(rule.accountId);
    const val = convertAmount(rule.amount, acc?.currency ?? baseCurrency, baseCurrency, exchangeRates);
    let cursor = new Date(rule.startDate);
    if (Number.isNaN(cursor.getTime())) continue;

    // Count occurrences up to cycleEnd (max 60 iterations safety guard)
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
export function evaluateMathExpression(expr: string): number | null {
  const cleaned = expr.replace(/,/g, '').replace(/[^0-9+\-*/().\s]/g, '').trim();
  if (!cleaned) return null;
  if (/^\d+(\.\d+)?$/.test(cleaned)) {
    const num = parseFloat(cleaned);
    return Number.isFinite(num) ? num : null;
  }
  try {
    // Tokenize & parse safely using shunting-yard (no eval/Function)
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
