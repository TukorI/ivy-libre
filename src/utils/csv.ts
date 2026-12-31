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
  { id: 'ivy', label: 'Ivy Wallet / Ivy Libre', hint: 'Standard Ivy CSV Export (inkl. Tags & Splits)' },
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
  'Tags',
  'Splits',
  'Attachments',
];

function escapeCsvCell(val: string | number | undefined | null): string {
  if (val === undefined || val === null) return '';
  let s = String(val);
  // Protect spreadsheets (Excel/Calc) from CSV formula injection while keeping real negative numbers intact
  if (typeof val !== 'number' && /^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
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
    const hasSplits = Boolean(t.splits && t.splits.length > 0);
    const cat = t.categoryId ? catMap.get(t.categoryId) : undefined;

    const splitsSerialized = hasSplits
      ? t.splits!
          .map((s) => `${catMap.get(s.categoryId ?? '')?.name ?? 'Uncategorized'}:${s.amount.toFixed(2)}`)
          .join(' | ')
      : '';
    const tagsSerialized = t.tags && t.tags.length > 0 ? t.tags.map((tg) => `#${tg}`).join(' ') : '';
    const attachmentsSerialized =
      t.attachments && t.attachments.length > 0 ? t.attachments.map((a) => a.name).join(' | ') : '';

    const cells = [
      t.dateTime,
      t.title ?? '',
      hasSplits ? 'Split' : cat?.name ?? '',
      acc?.name ?? 'Default',
      t.type === 'EXPENSE' ? -Math.abs(t.amount) : t.amount,
      acc?.currency ?? 'EUR',
      t.type,
      t.type === 'TRANSFER' ? t.amount : '',
      t.type === 'TRANSFER' ? acc?.currency ?? '' : '',
      toAcc?.name ?? '',
      t.type === 'TRANSFER' ? t.toAmount ?? t.amount : '',
      t.type === 'TRANSFER' ? toAcc?.currency ?? acc?.currency ?? '' : '',
      t.description ?? '',
      t.dueDate ?? '',
      t.id,
      tagsSerialized,
      splitsSerialized,
      attachmentsSerialized,
    ];
    rows.push(cells.map(escapeCsvCell).join(','));
  }
  return rows.join('\n');
}

function parseCsvRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      row.push(current.trim());
      current = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(current.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      current = '';
    } else {
      current += ch;
    }
  }
  row.push(current.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }
  return rows;
}

export function parseFlexibleAmount(raw: string): number {
  let s = raw
    .replace(/\u2212|\u2013|\u2014/g, '-')
    .replace(/\s+/g, '')
    .replace(/[€$£¥CHF]/gi, '')
    .trim();
  if (!s) return NaN;
  // Handle trailing minus from CAMT / Sparkasse exports (e.g. "45,00-")
  if (s.endsWith('-') && !s.startsWith('-')) {
    s = `-${s.slice(0, -1)}`;
  }
  s = s.replace(/['’]/g, '');
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (hasComma) {
    s = s.replace(',', '.');
  }
  const num = parseFloat(s.replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(num) ? num : NaN;
}

export function parseFlexibleDate(raw: string): string {
  const s = raw.trim();
  if (!s) return new Date().toISOString();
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
  detectInternalTransfers?: boolean;
  existingTransactions?: Transaction[];
  rules?: CategoryRule[];
}

export interface CsvImportResult {
  transactions: Transaction[];
  newAccounts: Account[];
  newCategories: Category[];
  duplicateCount: number;
  autoCategorizedCount: number;
  detectedTransfersCount: number;
  failedRows: number;
  detectedPreset: CsvPresetId;
  headers: string[];
}

const COUNTERPARTY_ACCOUNT_HEADER_RE = /(partner|empfänger|empfaenger|begünstigt|beguenstigt|gegenkonto|auftraggeber|gläubiger|glaeubiger|iban|bic)/i;

export function importTransactionsFromCsv(
  csvText: string,
  existingAccounts: Account[],
  existingCategories: Category[],
  baseCurrency: string,
  options: CsvImportOptions = {}
): CsvImportResult {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  const probeLines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (probeLines.length < 2) {
    return {
      transactions: [],
      newAccounts: [],
      newCategories: [],
      duplicateCount: 0,
      autoCategorizedCount: 0,
      detectedTransfersCount: 0,
      failedRows: 0,
      detectedPreset: options.preset ?? 'generic',
      headers: [],
    };
  }

  let probeHeaderIdx = 0;
  for (let i = 0; i < Math.min(20, probeLines.length - 1); i++) {
    const low = probeLines[i].toLowerCase();
    if (
      (low.includes('betrag') && (low.includes('buchung') || low.includes('verwendungszweck') || low.includes('partnername'))) ||
      (low.includes('amount') && (low.includes('date') || low.includes('title') || low.includes('description'))) ||
      (low.includes('gutschrift') && (low.includes('lastschrift') || low.includes('belastung'))) ||
      (low.includes('avisierungstext') || low.includes('partner-iban'))
    ) {
      probeHeaderIdx = i;
      break;
    }
  }

  const probeHeaderLine = probeLines[probeHeaderIdx];
  const delimiter = probeHeaderLine.split(';').length > probeHeaderLine.split(',').length ? ';' : ',';
  const parsedRows = parseCsvRows(cleaned, delimiter);
  if (parsedRows.length < 2) {
    return {
      transactions: [],
      newAccounts: [],
      newCategories: [],
      duplicateCount: 0,
      autoCategorizedCount: 0,
      detectedTransfersCount: 0,
      failedRows: 0,
      detectedPreset: options.preset ?? 'generic',
      headers: [],
    };
  }

  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(20, parsedRows.length - 1); i++) {
    const low = parsedRows[i].join(' ').toLowerCase();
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

  const rawHeaders = parsedRows[headerRowIdx];
  const headers = rawHeaders.map((h) => h.toLowerCase());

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

  const findTitleCol = (...candidates: string[]) => {
    for (const c of candidates) {
      const idx = headers.findIndex((h) => (h === c || h.includes(c)) && !/\b(iban|bic|blz|kontonummer)\b/i.test(h));
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const dateIdx = findCol('booking date', 'buchungsdatum', 'buchungstag', 'buchung', 'valutadatum', 'abschluss', 'completed date', 'started date', 'date', 'datum');
  const titleIdx = findTitleCol('title', 'partnername', 'auftraggeber', 'zahlungsempfänger', 'begünstigter', 'payee', 'empfänger', 'avisierungstext', 'description', 'name', 'partner');
  const descIdx = findCol('verwendungszweck', 'payment reference', 'buchungstext', 'text', 'mitteilung', 'zahlungsreferenz', 'kundenreferenz', 'description', 'memo', 'note');
  const catIdx = findCol('category', 'kategorie');
  const tagsIdx = findCol('tags');

  // CRITICAL FIX: Never treat Partner-IBAN / Empfänger-IBAN / Gegenkonto as the user's own account!
  // Only read an Account column for Ivy exports or when no targetAccountId was explicitly selected.
  let accIdx = -1;
  if (detectedPreset === 'ivy' || !options.targetAccountId) {
    accIdx = headers.findIndex(
      (h) =>
        (h === 'account' || h === 'konto' || h === 'kontoname') &&
        !COUNTERPARTY_ACCOUNT_HEADER_RE.test(h)
    );
  }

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
    if (!trimmed || trimmed.toLowerCase() === 'split') return undefined;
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
  let detectedTransfersCount = 0;
  let failedRows = 0;

  for (let i = headerRowIdx + 1; i < parsedRows.length; i++) {
    try {
      const cols = parsedRows[i];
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

      let toAcc =
        type === 'TRANSFER' && toAccIdx >= 0 && cols[toAccIdx]
          ? ensureAccount(cols[toAccIdx], baseCurrency)
          : undefined;

      const rawTitle = titleIdx >= 0 ? cols[titleIdx]?.trim() : '';
      const rawDesc = descIdx >= 0 && descIdx !== titleIdx ? cols[descIdx]?.trim() : '';
      const title = rawTitle || rawDesc || undefined;
      const description = rawDesc && rawDesc !== title ? rawDesc : undefined;

      const dateTime = dateIdx >= 0 && cols[dateIdx] ? parseFlexibleDate(cols[dateIdx]) : new Date().toISOString();
      const absAmount = Math.abs(rawAmt);

      // Optional smart internal transfer detection against other own accounts
      if (options.detectInternalTransfers && type !== 'TRANSFER' && existingAccounts.length >= 2) {
        const hay = `${title ?? ''} ${description ?? ''}`.toLowerCase();
        const otherOwnAcc = existingAccounts.find(
          (a) => a.id !== acc.id && a.name.trim().length >= 3 && hay.includes(a.name.toLowerCase())
        );
        if (otherOwnAcc && (hay.includes('umbuch') || hay.includes('transfer') || hay.includes('übertrag') || hay.includes('spar'))) {
          if (type === 'EXPENSE') {
            type = 'TRANSFER';
            toAcc = otherOwnAcc;
            detectedTransfersCount++;
          }
        }
      }

      // Duplicate detection
      const fp = transactionFingerprint({ dateTime, amount: absAmount, type, title });
      if (options.skipDuplicates && existingFingerprints.has(fp)) {
        duplicateCount++;
        continue;
      }
      existingFingerprints.add(fp);

      // Parse tags if exported
      const rawTags = tagsIdx >= 0 ? cols[tagsIdx] ?? '' : '';
      const parsedTags = rawTags
        ? rawTags
            .split(/[\s,]+/)
            .map((t) => t.replace(/^#+/, '').trim().toLowerCase())
            .filter(Boolean)
        : [];

      // Category via CSV column OR auto-categorization rules
      let cat = catIdx >= 0 ? ensureCategory(cols[catIdx] || '') : undefined;
      if (!cat && type !== 'TRANSFER' && options.rules && options.rules.length > 0) {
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
        categoryId: type !== 'TRANSFER' ? cat?.id : undefined,
        tags: parsedTags.length > 0 ? parsedTags : undefined,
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
    detectedTransfersCount,
    failedRows,
    detectedPreset,
    headers: rawHeaders,
  };
}

export function downloadFile(content: string | Blob, filename: string, mimeType?: string) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType ?? 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
