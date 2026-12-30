import type { Account, Category, CategoryRule, Transaction, TransactionType } from '../types';
import { generateId } from './math';
import { matchCategoryRule } from './rules';

export type CsvPresetId =
  | 'auto'
  | 'ivy'
  | 'ing'
  | 'dkb'
  | 'sparkasse'
  | 'erste_bank'
  | 'raiffeisen_at'
  | 'bawag_at'
  | 'postfinance_ch'
  | 'ubs_ch'
  | 'raiffeisen_ch'
  | 'n26'
  | 'revolut'
  | 'generic';

export const BANK_CSV_PRESETS: { id: CsvPresetId; label: string; hint: string }[] = [
  { id: 'auto', label: 'Auto-Detect Format (DE / AT / CH)', hint: 'Erkennt ING, DKB, Sparkasse, Erste Bank George, Raiffeisen, PostFinance, UBS, N26, Revolut automatisch' },
  { id: 'ivy', label: 'Ivy Wallet / Ivy Libre', hint: '15-Spalten Standard Ivy CSV Export' },
  { id: 'ing', label: 'ING (DE)', hint: 'Semikolon CSV: Buchung, Auftraggeber/Empfänger, Verwendungszweck, Betrag' },
  { id: 'dkb', label: 'DKB (DE)', hint: 'Semikolon CSV: Buchungsdatum, Zahlungsempfänger*in, Betrag (€)' },
  { id: 'sparkasse', label: 'Sparkasse (DE - CAMT)', hint: 'Semikolon CSV: Buchungstag, Begünstigter/Zahlungspflichtiger, Betrag' },
  { id: 'erste_bank', label: 'Erste Bank & Sparkasse (AT - George)', hint: 'Semikolon CSV: Buchungsdatum, Partnername, Buchungstext, Betrag' },
  { id: 'raiffeisen_at', label: 'Raiffeisen (AT - Mein ELBA)', hint: 'Semikolon CSV: Buchungsdatum, Zahlungsempfänger, Buchungstext, Betrag' },
  { id: 'bawag_at', label: 'BAWAG / easybank (AT)', hint: 'Semikolon CSV: Buchungsdatum, Buchungstext, Betrag' },
  { id: 'postfinance_ch', label: 'PostFinance (CH)', hint: 'CSV: Buchungsdatum, Avisierungstext, Gutschrift in CHF / Lastschrift in CHF' },
  { id: 'ubs_ch', label: 'UBS (CH)', hint: 'CSV: Buchungsdatum, Beschreibung, Belastung, Gutschrift' },
  { id: 'raiffeisen_ch', label: 'Raiffeisen (CH)', hint: 'CSV: Datum, Text, Belastung / Gutschrift' },
  { id: 'n26', label: 'N26 (DE / AT)', hint: 'Komma CSV: Date, Payee, Payment Reference, Amount (EUR)' },
  { id: 'revolut', label: 'Revolut', hint: 'Komma CSV: Started Date, Description, Amount, Currency' },
  { id: 'generic', label: 'Generische Bank CSV', hint: 'Beliebige CSV mit Spalten für Datum, Empfänger/Beschreibung und Betrag' },
];

export const IVY_CSV_COLUMNS = [
  'Date',
  'Title',
  'Category',
  'Account',
  'Amount',
  'Currency',
  'Type',
  'Transfer Amount',
  'Transfer Currency',
  'To Account',
  'Receive Amount',
  'Receive Currency',
  'Description',
  'Due Date',
  'ID',
];

function escapeCsvCell(val: string | number | undefined | null): string {
  const s = val === undefined || val === null ? '' : String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportTransactionsToCsv(
  transactions: Transaction[],
  accounts: Account[],
  categories: Category[]
): string {
  const accMap = new Map(accounts.map((a) => [a.id, a]));
  const catMap = new Map(categories.map((c) => [c.id, c]));

  const rows = [IVY_CSV_COLUMNS.join(',')];
  for (const t of transactions) {
    const acc = accMap.get(t.accountId);
    const toAcc = t.toAccountId ? accMap.get(t.toAccountId) : undefined;
    const cat = t.categoryId ? catMap.get(t.categoryId) : undefined;
    const cells = [
      t.dateTime,
      t.title ?? '',
      cat?.name ?? '',
      acc?.name ?? 'Default',
      t.type === 'EXPENSE' ? -Math.abs(t.amount) : t.amount,
      acc?.currency ?? 'USD',
      t.type,
      t.type === 'TRANSFER' ? t.amount : '',
      t.type === 'TRANSFER' ? acc?.currency ?? '' : '',
      toAcc?.name ?? '',
      t.type === 'TRANSFER' ? t.toAmount ?? t.amount : '',
      t.type === 'TRANSFER' ? toAcc?.currency ?? acc?.currency ?? '' : '',
      t.description ?? '',
      t.dueDate ?? '',
      t.id,
    ];
    rows.push(cells.map(escapeCsvCell).join(','));
  }
  return rows.join('\n');
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseFlexibleAmount(raw: string): number {
  let s = raw.replace(/\s+/g, '').replace(/[€$£¥CHF]/gi, '').trim();
  if (!s) return NaN;
  // Handle Swiss thousand separator apostrophes: "1'234.50" or "1’234.50"
  s = s.replace(/['’]/g, '');
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    // Whichever appears last is the decimal separator
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (hasComma) {
    // e.g. "-45,90" -> "-45.90"
    s = s.replace(',', '.');
  }
  const num = parseFloat(s.replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(num) ? num : NaN;
}

export function parseFlexibleDate(raw: string): string {
  const s = raw.trim();
  if (!s) return new Date().toISOString();
  // German DD.MM.YYYY or DD.MM.YY
  const deMatch = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/);
  if (deMatch) {
    const day = parseInt(deMatch[1], 10);
    const month = parseInt(deMatch[2], 10) - 1;
    let year = parseInt(deMatch[3], 10);
    if (year < 100) year += 2000;
    const d = new Date(year, month, day, 12, 0, 0);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

function transactionFingerprint(t: { dateTime: string; amount: number; type: TransactionType; title?: string }): string {
  const day = t.dateTime.slice(0, 10);
  const amt = Math.round(Math.abs(t.amount) * 100);
  const normTitle = (t.title ?? '').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 48);
  return `${day}|${t.type}|${amt}|${normTitle}`;
}

export interface CsvImportOptions {
  preset?: CsvPresetId;
  targetAccountId?: string;
  skipDuplicates?: boolean;
  existingTransactions?: Transaction[];
  rules?: CategoryRule[];
}

export interface CsvImportResult {
  transactions: Transaction[];
  newAccounts: Account[];
  newCategories: Category[];
  duplicateCount: number;
  autoCategorizedCount: number;
  failedRows: number;
  detectedPreset: CsvPresetId;
}

export function importTransactionsFromCsv(
  csvText: string,
  existingAccounts: Account[],
  existingCategories: Category[],
  baseCurrency: string,
  options: CsvImportOptions = {}
): CsvImportResult {
  const lines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return {
      transactions: [],
      newAccounts: [],
      newCategories: [],
      duplicateCount: 0,
      autoCategorizedCount: 0,
      failedRows: 0,
      detectedPreset: options.preset ?? 'generic',
    };
  }

  // Locate header row (banks like ING/DKB often have 4-12 metadata lines before the actual CSV header)
  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(20, lines.length - 1); i++) {
    const low = lines[i].toLowerCase();
    if (
      (low.includes('betrag') && (low.includes('buchung') || low.includes('verwendungszweck') || low.includes('partnername'))) ||
      (low.includes('amount') && (low.includes('date') || low.includes('title') || low.includes('description'))) ||
      (low.includes('gutschrift') && (low.includes('lastschrift') || low.includes('belastung'))) ||
      (low.includes('avisierungstext') || low.includes('partner-iban'))
    ) {
      headerRowIdx = i;
      break;
    }
  }

  const headerLine = lines[headerRowIdx];
  const delimiter = headerLine.split(';').length > headerLine.split(',').length ? ';' : ',';
  const headers = parseCsvLine(headerLine, delimiter).map((h) => h.toLowerCase());

  // Auto-detect preset if requested
  let detectedPreset: CsvPresetId = options.preset && options.preset !== 'auto' ? options.preset : 'generic';
  if (!options.preset || options.preset === 'auto') {
    const joined = headers.join('|');
    if (joined.includes('transfer amount') && joined.includes('account')) detectedPreset = 'ivy';
    else if (joined.includes('auftraggeber/empfänger') && joined.includes('buchung')) detectedPreset = 'ing';
    else if (joined.includes('partnername') || (joined.includes('buchungstext') && joined.includes('partner-iban'))) detectedPreset = 'erste_bank';
    else if (joined.includes('mein elba') || (joined.includes('text') && joined.includes('zahlungsempfänger'))) detectedPreset = 'raiffeisen_at';
    else if (joined.includes('avisierungstext') || joined.includes('gutschrift in chf')) detectedPreset = 'postfinance_ch';
    else if (joined.includes('belastung') && joined.includes('gutschrift')) detectedPreset = 'ubs_ch';
    else if (joined.includes('zahlungsempfänger') || joined.includes('buchungsdatum')) detectedPreset = 'dkb';
    else if (joined.includes('buchungstag') && joined.includes('begünstigter')) detectedPreset = 'sparkasse';
    else if (joined.includes('payee') && (joined.includes('payment reference') || joined.includes('booking date'))) detectedPreset = 'n26';
    else if (joined.includes('started date') || joined.includes('completed date')) detectedPreset = 'revolut';
  }

  const findCol = (...candidates: string[]) => {
    for (const c of candidates) {
      const idx = headers.findIndex((h) => h === c || h.includes(c));
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const dateIdx = findCol('booking date', 'buchungsdatum', 'buchungstag', 'buchung', 'valutadatum', 'abschluss', 'completed date', 'started date', 'date', 'datum');
  const titleIdx = findCol('title', 'partnername', 'auftraggeber', 'zahlungsempfänger', 'begünstigter', 'payee', 'empfänger', 'partner', 'avisierungstext', 'description', 'name');
  const descIdx = findCol('verwendungszweck', 'payment reference', 'buchungstext', 'text', 'mitteilung', 'zahlungsreferenz', 'kundenreferenz', 'description', 'memo', 'note');
  const catIdx = findCol('category', 'kategorie');
  const accIdx = findCol('account', 'konto', 'kontonummer', 'iban');
  const amtIdx = findCol('amount', 'betrag');
  const debitIdx = findCol('belastung', 'lastschrift in chf', 'lastschrift', 'auszahlung', 'debit');
  const creditIdx = findCol('gutschrift in chf', 'gutschrift', 'einzahlung', 'credit');
  const curIdx = findCol('currency', 'währung', 'waehrung');
  const typeIdx = findCol('type', 'typ', 'umsatzart');
  const toAccIdx = findCol('to account');
  const recAmtIdx = findCol('receive amount');

  const accByName = new Map(existingAccounts.map((a) => [a.name.toLowerCase(), a]));
  const catByName = new Map(existingCategories.map((c) => [c.name.toLowerCase(), c]));
  const newAccounts: Account[] = [];
  const newCategories: Category[] = [];
  const transactions: Transaction[] = [];

  const existingFingerprints = new Set<string>(
    options.skipDuplicates && options.existingTransactions
      ? options.existingTransactions.map((t) => transactionFingerprint(t))
      : []
  );

  const defaultAccount =
    (options.targetAccountId ? existingAccounts.find((a) => a.id === options.targetAccountId) : undefined) ??
    existingAccounts[0];

  const ensureAccount = (name: string, currency?: string): Account => {
    const trimmed = name.trim();
    if (!trimmed && defaultAccount) return defaultAccount;
    const key = (trimmed || 'cash').toLowerCase();
    const found = accByName.get(key);
    if (found) return found;
    const acc: Account = {
      id: generateId(),
      name: trimmed || 'Imported Account',
      currency: (currency || baseCurrency).toUpperCase(),
      color: '#5C3DF5',
      icon: 'wallet',
      includeInBalance: true,
      orderNum: existingAccounts.length + newAccounts.length,
    };
    accByName.set(key, acc);
    newAccounts.push(acc);
    return acc;
  };

  const ensureCategory = (name: string): Category | undefined => {
    const trimmed = name.trim();
    if (!trimmed) return undefined;
    const key = trimmed.toLowerCase();
    const found = catByName.get(key);
    if (found) return found;
    const cat: Category = {
      id: generateId(),
      name: trimmed,
      color: '#3193F5',
      icon: 'shopping-bag',
      orderNum: existingCategories.length + newCategories.length,
    };
    catByName.set(key, cat);
    newCategories.push(cat);
    return cat;
  };

  let duplicateCount = 0;
  let autoCategorizedCount = 0;
  let failedRows = 0;

  for (let i = headerRowIdx + 1; i < lines.length; i++) {
    try {
      const cols = parseCsvLine(lines[i], delimiter);
      let rawAmt = amtIdx >= 0 ? parseFlexibleAmount(cols[amtIdx] ?? '') : NaN;
      if (!Number.isFinite(rawAmt) && (debitIdx >= 0 || creditIdx >= 0)) {
        const dAmt = debitIdx >= 0 ? parseFlexibleAmount(cols[debitIdx] ?? '') : NaN;
        const cAmt = creditIdx >= 0 ? parseFlexibleAmount(cols[creditIdx] ?? '') : NaN;
        if (Number.isFinite(cAmt) && cAmt > 0) rawAmt = cAmt;
        else if (Number.isFinite(dAmt) && dAmt > 0) rawAmt = -Math.abs(dAmt);
      }
      if (!Number.isFinite(rawAmt) || rawAmt === 0) {
        failedRows++;
        continue;
      }

      const rawType = typeIdx >= 0 ? (cols[typeIdx] ?? '').toUpperCase() : '';
      let type: TransactionType = 'EXPENSE';
      if (rawType.includes('TRANS') || rawType.includes('UMBUCH')) type = 'TRANSFER';
      else if (rawType.includes('INC') || rawType.includes('EINNAHME') || rawType.includes('CREDIT')) type = 'INCOME';
      else if (rawType.includes('EXP') || rawType.includes('AUSGABE') || rawType.includes('DEBIT')) type = 'EXPENSE';
      else type = rawAmt > 0 ? 'INCOME' : 'EXPENSE';

      const acc =
        accIdx >= 0 && cols[accIdx]
          ? ensureAccount(cols[accIdx], curIdx >= 0 ? cols[curIdx] : baseCurrency)
          : defaultAccount ?? ensureAccount('Main Account', curIdx >= 0 ? cols[curIdx] : baseCurrency);

      const toAcc =
        type === 'TRANSFER' && toAccIdx >= 0 && cols[toAccIdx]
          ? ensureAccount(cols[toAccIdx], baseCurrency)
          : undefined;

      const rawTitle = titleIdx >= 0 ? cols[titleIdx]?.trim() : '';
      const rawDesc = descIdx >= 0 && descIdx !== titleIdx ? cols[descIdx]?.trim() : '';
      const title = rawTitle || rawDesc || undefined;
      const description = rawDesc && rawDesc !== title ? rawDesc : undefined;

      const dateTime = dateIdx >= 0 && cols[dateIdx] ? parseFlexibleDate(cols[dateIdx]) : new Date().toISOString();
      const absAmount = Math.abs(rawAmt);

      // Duplicate detection
      const fp = transactionFingerprint({ dateTime, amount: absAmount, type, title });
      if (options.skipDuplicates && existingFingerprints.has(fp)) {
        duplicateCount++;
        continue;
      }
      existingFingerprints.add(fp);

      // Category via CSV column OR auto-categorization rules
      let cat = catIdx >= 0 ? ensureCategory(cols[catIdx] || '') : undefined;
      if (!cat && options.rules && options.rules.length > 0) {
        const matchedRule = matchCategoryRule(title, description, type, options.rules);
        if (matchedRule) {
          cat = existingCategories.find((c) => c.id === matchedRule.categoryId);
          if (cat) autoCategorizedCount++;
        }
      }

      const recAmt = recAmtIdx >= 0 ? parseFlexibleAmount(cols[recAmtIdx] ?? '') : NaN;

      transactions.push({
        id: generateId(),
        type,
        accountId: acc.id,
        amount: absAmount,
        toAccountId: toAcc?.id,
        toAmount: toAcc ? (Number.isFinite(recAmt) && recAmt > 0 ? Math.abs(recAmt) : absAmount) : undefined,
        categoryId: cat?.id,
        title,
        description,
        dateTime,
      });
    } catch {
      failedRows++;
    }
  }

  return {
    transactions,
    newAccounts,
    newCategories,
    duplicateCount,
    autoCategorizedCount,
    failedRows,
    detectedPreset,
  };
}

export function downloadFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
