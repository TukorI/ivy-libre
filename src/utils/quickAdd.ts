import type { Account, Category, CategoryRule, TransactionType } from '../types';
import { evaluateMathExpression } from './math';
import { matchCategoryRule } from './rules';

export interface ParsedQuickAdd {
  type: TransactionType;
  amount: number;
  title: string;
  accountId?: string;
  toAccountId?: string;
  categoryId?: string;
  tags: string[];
  dateTime: string;
}

/**
 * Offline natural-language parser for rapid transaction entry:
 * Examples:
 *  - "14,90 REWE #essen"
 *  - "+2800 Gehalt"
 *  - "500 Giro -> Sparkonto Rücklage"
 *  - "12,50 + 4,90 Bäckerei gestern #frühstück"
 */
export function parseQuickAddInput(
  rawInput: string,
  accounts: Account[],
  categories: Category[],
  rules: CategoryRule[]
): ParsedQuickAdd | null {
  const input = rawInput.trim();
  if (!input) return null;

  // 1. Extract #tags
  const tags: string[] = [];
  let working = input.replace(/#([a-zA-Z0-9äöüÄÖÜß_-]+)/g, (_, tag: string) => {
    const clean = tag.toLowerCase();
    if (!tags.includes(clean)) tags.push(clean);
    return '';
  }).trim();

  // 2. Detect relative date keywords
  const date = new Date();
  if (/\b(vorgestern)\b/i.test(working)) {
    date.setDate(date.getDate() - 2);
    working = working.replace(/\b(vorgestern)\b/i, '').trim();
  } else if (/\b(gestern|yesterday)\b/i.test(working)) {
    date.setDate(date.getDate() - 1);
    working = working.replace(/\b(gestern|yesterday)\b/i, '').trim();
  } else if (/\b(heute|today)\b/i.test(working)) {
    working = working.replace(/\b(heute|today)\b/i, '').trim();
  }

  // 3. Detect explicit type prefix
  let explicitType: TransactionType | null = null;
  if (/^\+/.test(working) || /\b(einnahme|income|gehalt|lohn|gutschrift)\b/i.test(working)) {
    if (/^\+/.test(working)) {
      explicitType = 'INCOME';
      working = working.slice(1).trim();
    } else if (/^(einnahme|income)\s+/i.test(working)) {
      explicitType = 'INCOME';
      working = working.replace(/^(einnahme|income)\s+/i, '').trim();
    }
  } else if (/^(ausgabe|expense)\s+/i.test(working)) {
    explicitType = 'EXPENSE';
    working = working.replace(/^(ausgabe|expense)\s+/i, '').trim();
  }

  // 4. Extract leading or trailing arithmetic/amount token (supports German comma decimals like 14,90)
  // Try leading expression like "12,50 + 4,90" or "14,90" or "-25.40"
  let amount: number | null = null;
  let rest = working;

  const leadingExprMatch = working.match(/^(-?\d+(?:[.,]\d{1,2})?(?:\s*[+\-*/]\s*\d+(?:[.,]\d{1,2})?)*)(?:\s*(?:€|eur|chf|\$|gbp))?(?:\s+|$)/i);
  if (leadingExprMatch) {
    const rawExpr = leadingExprMatch[1].replace(/,/g, '.');
    const isNeg = rawExpr.startsWith('-');
    const evalVal = evaluateMathExpression(isNeg ? rawExpr.slice(1) : rawExpr);
    if (evalVal !== null && evalVal > 0) {
      amount = evalVal;
      if (isNeg && !explicitType) explicitType = 'EXPENSE';
      rest = working.slice(leadingExprMatch[0].length).trim();
    }
  }

  if (amount === null) {
    // Try trailing amount like "REWE 14,90"
    const trailingMatch = working.match(/\s+([+-]?\d+(?:[.,]\d{1,2})?)\s*(?:€|eur|chf|\$|gbp)?$/i);
    if (trailingMatch) {
      const rawNum = trailingMatch[1].replace(/,/g, '.');
      if (rawNum.startsWith('+') && !explicitType) explicitType = 'INCOME';
      const parsed = Math.abs(parseFloat(rawNum));
      if (Number.isFinite(parsed) && parsed > 0) {
        amount = Math.round(parsed * 100) / 100;
        rest = working.slice(0, working.length - trailingMatch[0].length).trim();
      }
    }
  }

  if (amount === null || amount <= 0) return null;

  // 5. Detect Transfer pattern "From -> To [optional title]"
  let type: TransactionType = explicitType ?? 'EXPENSE';
  let accountId: string | undefined = accounts[0]?.id;
  let toAccountId: string | undefined;
  let title = rest;

  const arrowMatch = rest.match(/^(.+?)\s*(?:->|→|=>)\s*(.+)$/);
  if (arrowMatch && accounts.length >= 2) {
    const leftRaw = arrowMatch[1].trim().toLowerCase();
    const rightParts = arrowMatch[2].trim().split(/\s+/);
    const fromAcc = accounts.find((a) => a.name.toLowerCase().includes(leftRaw) || leftRaw.includes(a.name.toLowerCase()));
    const toAcc = accounts.find((a) => {
      const low = a.name.toLowerCase();
      return a.id !== fromAcc?.id && (rightParts[0] && low.includes(rightParts[0].toLowerCase()));
    });
    if (fromAcc && toAcc) {
      type = 'TRANSFER';
      accountId = fromAcc.id;
      toAccountId = toAcc.id;
      title = rightParts.slice(1).join(' ').trim() || `${fromAcc.name} → ${toAcc.name}`;
    }
  }

  // 6. Auto-match category via rules or direct category name / tag match
  let categoryId: string | undefined;
  if (type !== 'TRANSFER') {
    const rule = matchCategoryRule(title, undefined, type, rules);
    if (rule) {
      categoryId = rule.categoryId;
      if (!explicitType && rule.transactionType === 'INCOME') {
        type = 'INCOME';
      }
    } else {
      // Check if any tag or word directly matches a category name
      const hay = `${title} ${tags.join(' ')}`.toLowerCase();
      const directCat = categories.find((c) => {
        const firstWord = c.name.toLowerCase().split(/[\s&/]+/)[0];
        return firstWord.length >= 3 && hay.includes(firstWord);
      });
      if (directCat) categoryId = directCat.id;
    }
  }

  return {
    type,
    amount,
    title: title || (type === 'INCOME' ? 'Income' : type === 'TRANSFER' ? 'Transfer' : 'Expense'),
    accountId,
    toAccountId,
    categoryId,
    tags,
    dateTime: date.toISOString(),
  };
}
