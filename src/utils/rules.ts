import type { CategoryRule, Transaction, TransactionType } from '../types';

const NESTED_QUANTIFIER_RE = /\([^)]*[+*{][^)]*\)\s*[+*{]/;
const ADJACENT_QUANTIFIER_RE = /(?:[+*]|\{\d+(?:,\d*)?\})\s*(?:[+*]|\{\d+(?:,\d*)?\})/;

export function isSafeRegexPattern(pattern: string): boolean {
  const trimmed = pattern.trim();
  if (!trimmed || trimmed.length > 120) return false;
  if (NESTED_QUANTIFIER_RE.test(trimmed) || ADJACENT_QUANTIFIER_RE.test(trimmed)) return false;
  try {
    new RegExp(trimmed, 'i');
    return true;
  } catch {
    return false;
  }
}

export function matchCategoryRule(
  title: string | undefined,
  description: string | undefined,
  type: TransactionType,
  rules: CategoryRule[]
): CategoryRule | null {
  if (type === 'TRANSFER') return null;
  const hay = `${title ?? ''} ${description ?? ''}`.trim().toLowerCase();
  if (!hay) return null;

  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.transactionType !== 'ALL' && rule.transactionType !== type) continue;
    const rawPattern = rule.pattern.trim();
    if (!rawPattern) continue;

    if (rule.matchMode === 'regex') {
      if (!isSafeRegexPattern(rawPattern)) continue;
      try {
        const re = new RegExp(rawPattern, 'i');
        if (re.test(`${title ?? ''} ${description ?? ''}`.slice(0, 512))) return rule;
      } catch {
        continue;
      }
    } else if (rule.matchMode === 'exact') {
      const candidates = rawPattern.split(',').map((p) => p.trim().toLowerCase()).filter(Boolean);
      const tLow = (title ?? '').trim().toLowerCase();
      if (candidates.some((c) => tLow === c)) return rule;
    } else {
      const candidates = rawPattern.split(',').map((p) => p.trim().toLowerCase()).filter(Boolean);
      if (candidates.some((c) => hay.includes(c))) return rule;
    }
  }
  return null;
}

export function applyRulesToTransactions(
  transactions: Transaction[],
  rules: CategoryRule[]
): { updated: Transaction[]; matchedCount: number } {
  let matchedCount = 0;
  const updated = transactions.map((t) => {
    // Never overwrite already categorized, transfer, or split transactions
    if (t.categoryId || (t.splits && t.splits.length > 0) || t.type === 'TRANSFER') return t;
    const match = matchCategoryRule(t.title, t.description, t.type, rules);
    if (match) {
      matchedCount++;
      return { ...t, categoryId: match.categoryId };
    }
    return t;
  });
  return { updated, matchedCount };
}
