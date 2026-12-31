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
function normalizeQuickNumberTokens(expr: string): string {
  return expr
    .replace(/\u2212/g, '-')
    .replace(/['’]/g, '')
    .replace(/\d{1,3}(?:\.\d{3})+,\d{1,2}/g, (m) => m.replace(/\./g, '').replace(',', '.'))
    .replace(/\d{1,3}(?:,\d{3})+\.\d{1,2}/g, (m) => m.replace(/,/g, ''))
    .replace(/,/g, '.');
}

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

  // 3. Detect explicit type prefix or clear income keywords
  let explicitType: TransactionType | null = null;
  if (/^\+/.test(working)) {
    explicitType = 'INCOME';
    working = working.slice(1).trim();
  } else if (/^(einnahme|income)\s+/i.test(working)) {
    explicitType = 'INCOME';
    working = working.replace(/^(einnahme|income)\s+/i, '').trim();
  } else if (/^(ausgabe|expense)\s+/i.test(working)) {
    explicitType = 'EXPENSE';
    working = working.replace(/^(ausgabe|expense)\s+/i, '').trim();
  } else if (/\b(einnahme|income|gehalt|lohn|salär|gutschrift|erstattung|dividende|bonus)\b/i.test(working)) {
    explicitType = 'INCOME';
  }

  // 4. Extract leading or trailing arithmetic/amount token (supports DE thousands 1.250,50, CH 1'250.50, and comma decimals)
  let amount: number | null = null;
  let rest = working;

  const numAtom = '(?:\\d{1,3}(?:[.,\'’]\\d{3})+|\\d+)(?:[.,]\\d{1,2})?';
  const leadingExprRe = new RegExp(`^(-?${numAtom}(?:\\s*[+\\-*/]\\s*${numAtom})*)(?:\\s*(?:€|eur|chf|\\$|gbp))?(?:\\s+|$)`, 'i');
  const leadingExprMatch = working.match(leadingExprRe);
  if (leadingExprMatch) {
    const rawExpr = normalizeQuickNumberTokens(leadingExprMatch[1]);
    const isNeg = rawExpr.startsWith('-');
    const evalVal = evaluateMathExpression(isNeg ? rawExpr.slice(1) : rawExpr);
    if (evalVal !== null && evalVal > 0) {
      amount = evalVal;
      if (isNeg) explicitType = 'EXPENSE';
      rest = working.slice(leadingExprMatch[0].length).trim();
    }
  }

  if (amount === null) {
    const trailingRe = new RegExp(`\\s+([+-]?${numAtom})\\s*(?:€|eur|chf|\\$|gbp)?$`, 'i');
    const trailingMatch = working.match(trailingRe);
    if (trailingMatch) {
      const rawNum = normalizeQuickNumberTokens(trailingMatch[1]);
      if (rawNum.startsWith('+')) explicitType = 'INCOME';
      else if (rawNum.startsWith('-')) explicitType = 'EXPENSE';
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
