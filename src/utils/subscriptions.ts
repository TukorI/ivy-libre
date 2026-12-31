import type { Account, ExchangeRate, IntervalType, PlannedPaymentRule, Transaction } from '../types';
import { convertAmount } from './math';

export interface DetectedSubscription {
  key: string;
  title: string;
  cadence: IntervalType;
  cadenceLabel: string;
  latestAmount: number;
  originalAmount?: number;
  previousAmount?: number;
  priceChangePct?: number;
  monthlyEquivalent: number;
  annualTotal: number;
  accountId: string;
  categoryId?: string;
  lastChargedAt: string;
  occurrences: number;
  isTrackedInPlanned: boolean;
}

const KNOWN_SUB_KEYWORDS = [
  'netflix',
  'spotify',
  'disney',
  'prime',
  'youtube',
  'apple',
  'icloud',
  'google one',
  'microsoft',
  'adobe',
  'openai',
  'chatgpt',
  'gym',
  'fitness',
  'mcfit',
  'fitx',
  'vodafone',
  'telekom',
  'o2',
  'congstar',
  'internet',
  'fiber',
  'strom',
  'electricity',
  'insurance',
  'versicherung',
  'rundfunk',
  'gez',
  'deutschlandticket',
  'orf',
  'gis',
  'wien energie',
  'wiener netze',
  'verbund',
  'evn',
  'magenta',
  'drei',
  'a1 telekom',
  'klimaticket',
  'serafe',
  'billag',
  'swisscom',
  'sunrise',
  'salt mobile',
  'helsana',
  'swica',
  'css versicherung',
  'sanitas',
  'halbtax',
  'generalabonnement',
  'sbb',
  'streaming',
  'subscription',
  'abo',
  'mitgliedschaft',
  'membership',
];

function toMonthlyMultiplier(intervalType: IntervalType, intervalN = 1): number {
  const n = Math.max(1, intervalN);
  if (intervalType === 'DAY') return 30.4375 / n;
  if (intervalType === 'WEEK') return 4.345 / n;
  if (intervalType === 'MONTH') return 1 / n;
  return 1 / (12 * n);
}

export function detectSubscriptions(params: {
  transactions: Transaction[];
  plannedRules: PlannedPaymentRule[];
  accounts: Account[];
  baseCurrency: string;
  exchangeRates: ExchangeRate[];
  lang?: 'de' | 'en';
}): {
  items: DetectedSubscription[];
  monthlyTotal: number;
  annualTotal: number;
  priceHikeCount: number;
} {
  const { transactions, plannedRules, accounts, baseCurrency, exchangeRates } = params;
  const activeLang: 'de' | 'en' =
    params.lang ?? (typeof document !== 'undefined' && document.documentElement.lang.toLowerCase().startsWith('de') ? 'de' : 'en');
  const formatCadence = (c: IntervalType) => {
    if (activeLang === 'de') {
      return c === 'DAY' ? 'Täglich' : c === 'WEEK' ? 'Wöchentlich' : c === 'YEAR' ? 'Jährlich' : 'Monatlich';
    }
    return c === 'DAY' ? 'Daily' : c === 'WEEK' ? 'Weekly' : c === 'YEAR' ? 'Yearly' : 'Monthly';
  };
  const accMap = new Map(accounts.map((a) => [a.id, a]));
  const plannedTitles = new Set(
    plannedRules.map((r) => (r.title ?? '').trim().toLowerCase()).filter(Boolean)
  );

  // Group EXPENSE transactions by normalized merchant/title
  const byTitle = new Map<string, Transaction[]>();
  for (const t of transactions) {
    if (t.type !== 'EXPENSE') continue;
    const raw = (t.title ?? '').trim();
    if (!raw || raw.length < 2) continue;
    const key = raw.toLowerCase().replace(/\s+/g, ' ');
    const list = byTitle.get(key) ?? [];
    list.push(t);
    byTitle.set(key, list);
  }

  const detected: DetectedSubscription[] = [];
  const seenKeys = new Set<string>();

  for (const [key, list] of byTitle.entries()) {
    const sorted = [...list].sort(
      (a, b) => new Date(a.dateTime).getTime() - new Date(b.dateTime).getTime()
    );
    const hasKnownKeyword = KNOWN_SUB_KEYWORDS.some((kw) => key.includes(kw));
    if (sorted.length < 2 && !hasKnownKeyword && !plannedTitles.has(key)) continue;

    let cadence: IntervalType = 'MONTH';
    if (sorted.length >= 2) {
      const diffs: number[] = [];
      for (let i = 1; i < sorted.length; i++) {
        const days =
          (new Date(sorted[i].dateTime).getTime() - new Date(sorted[i - 1].dateTime).getTime()) /
          (1000 * 60 * 60 * 24);
        if (days > 0) diffs.push(days);
      }
      if (diffs.length > 0) {
        const avgDays = diffs.reduce((s, d) => s + d, 0) / diffs.length;
        if (avgDays >= 5 && avgDays <= 10) cadence = 'WEEK';
        else if (avgDays >= 20 && avgDays <= 45) cadence = 'MONTH';
        else if (avgDays >= 330 && avgDays <= 395) cadence = 'YEAR';
        else if (!hasKnownKeyword && !plannedTitles.has(key)) {
          // Non-subscription sporadic expense with varying interval -> skip unless similar amounts
          const amts = sorted.map((s) => s.amount);
          const min = Math.min(...amts);
          const max = Math.max(...amts);
          if (max > min * 1.15) continue;
        }
      }
    }

    const latest = sorted[sorted.length - 1];
    const prev = sorted.length >= 2 ? sorted[sorted.length - 2] : undefined;
    const acc = accMap.get(latest.accountId);
    const latestBase = convertAmount(latest.amount, acc?.currency ?? baseCurrency, baseCurrency, exchangeRates);
    const prevBase = prev
      ? convertAmount(prev.amount, accMap.get(prev.accountId)?.currency ?? baseCurrency, baseCurrency, exchangeRates)
      : undefined;

    let priceChangePct: number | undefined;
    if (prevBase && prevBase > 0 && latestBase > prevBase * 1.02) {
      priceChangePct = Math.round(((latestBase - prevBase) / prevBase) * 100);
    }

    const mult = toMonthlyMultiplier(cadence, 1);
    const monthlyEquivalent = Math.round(latestBase * mult * 100) / 100;
    const annualTotal = Math.round(monthlyEquivalent * 12 * 100) / 100;

    seenKeys.add(key);
    detected.push({
      key,
      title: latest.title ?? key,
      cadence,
      cadenceLabel: formatCadence(cadence),
      latestAmount: Math.round(latestBase * 100) / 100,
      originalAmount: latest.amount,
      previousAmount: prevBase ? Math.round(prevBase * 100) / 100 : undefined,
      priceChangePct,
      monthlyEquivalent,
      annualTotal,
      accountId: latest.accountId,
      categoryId: latest.categoryId,
      lastChargedAt: latest.dateTime,
      occurrences: sorted.length,
      isTrackedInPlanned: plannedTitles.has(key),
    });
  }

  // Also include recurring EXPENSE PlannedPaymentRules that don't yet have historical transactions
  for (const rule of plannedRules) {
    if (rule.type !== 'EXPENSE' || rule.oneTime) continue;
    const key = (rule.title ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!key || seenKeys.has(key)) continue;
    const acc = accMap.get(rule.accountId);
    const amtBase = convertAmount(rule.amount, acc?.currency ?? baseCurrency, baseCurrency, exchangeRates);
    const mult = toMonthlyMultiplier(rule.intervalType, rule.intervalN);
    const monthlyEquivalent = Math.round(amtBase * mult * 100) / 100;
    const annualTotal = Math.round(monthlyEquivalent * 12 * 100) / 100;
    detected.push({
      key,
      title: rule.title || 'Recurring Bill',
      cadence: rule.intervalType,
      cadenceLabel: formatCadence(rule.intervalType),
      latestAmount: Math.round(amtBase * 100) / 100,
      originalAmount: rule.amount,
      monthlyEquivalent,
      annualTotal,
      accountId: rule.accountId,
      categoryId: rule.categoryId,
      lastChargedAt: rule.startDate,
      occurrences: 1,
      isTrackedInPlanned: true,
    });
  }

  detected.sort((a, b) => b.monthlyEquivalent - a.monthlyEquivalent);
  const monthlyTotal = Math.round(detected.reduce((s, d) => s + d.monthlyEquivalent, 0) * 100) / 100;
  const annualTotal = Math.round(monthlyTotal * 12 * 100) / 100;
  const priceHikeCount = detected.filter((d) => (d.priceChangePct ?? 0) > 0).length;

  return { items: detected, monthlyTotal, annualTotal, priceHikeCount };
}
