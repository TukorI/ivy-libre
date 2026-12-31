import JSZip from 'jszip';
import type { Transaction, Account, Category, ExchangeRate } from '../types';
import { formatMoney } from './format';
import { convertAmount, getTransactionCategoryParts } from './math';
import { exportTransactionsToCsv, downloadFile } from './csv';
import { isSafeAttachmentDataUrl } from './pin';

function escapeHtml(raw: string | undefined | null): string {
  const s = raw ?? '';
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeFilename(raw: string): string {
  return raw
    .replace(/[^a-zA-Z0-9äöüÄÖÜß._-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 64);
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx < 0) return null;
    const base64 = dataUrl.slice(commaIdx + 1);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export interface PrintableReportOptions {
  exchangeRates?: ExchangeRate[];
  hideBalance?: boolean;
  showDecimals?: boolean;
  lang?: 'de' | 'en';
}

export function buildFinancialReportHtml(
  transactions: Transaction[],
  accounts: Account[],
  categories: Category[],
  baseCurrency: string,
  periodName: string,
  options: PrintableReportOptions = {}
): string {
  const { exchangeRates = [], hideBalance = false, showDecimals = true, lang = 'de' } = options;
  const isDe = lang === 'de';
  const accMap = new Map(accounts.map((a) => [a.id, a]));
  const catMap = new Map(categories.map((c) => [c.id, c]));

  let totalIncome = 0;
  let totalExpense = 0;
  const catTotals = new Map<string, number>();

  for (const t of transactions) {
    const acc = accMap.get(t.accountId);
    const txCurrency = acc?.currency ?? baseCurrency;
    const converted = convertAmount(t.amount, txCurrency, baseCurrency, exchangeRates);
    if (t.type === 'INCOME') totalIncome += converted;
    if (t.type === 'EXPENSE') {
      totalExpense += converted;
      for (const part of getTransactionCategoryParts(t)) {
        const key = part.categoryId ? catMap.get(part.categoryId)?.name ?? (isDe ? 'Ohne Kategorie' : 'Uncategorized') : isDe ? 'Ohne Kategorie' : 'Uncategorized';
        const partConv = convertAmount(part.amount, txCurrency, baseCurrency, exchangeRates);
        catTotals.set(key, (catTotals.get(key) ?? 0) + partConv);
      }
    }
  }
  const net = totalIncome - totalExpense;

  const fmtOpts = { showDecimals, hideBalance };

  const catSummaryRows = Array.from(catTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .map(
      ([catName, val]) => `
        <tr>
          <td>${escapeHtml(catName)}</td>
          <td style="text-align:right; font-family:monospace; font-weight:600">${escapeHtml(formatMoney(val, baseCurrency, fmtOpts))}</td>
          <td style="text-align:right; font-family:monospace; color:#666">${totalExpense > 0 ? Math.round((val / totalExpense) * 100) : 0}%</td>
        </tr>`
    )
    .join('');

  const rowsHtml = transactions
    .map((t) => {
      const acc = accMap.get(t.accountId);
      const txCurrency = acc?.currency ?? baseCurrency;
      const hasSplits = Boolean(t.splits && t.splits.length > 0);
      const catLabel = hasSplits
        ? t.splits!
            .map((s) => `${catMap.get(s.categoryId ?? '')?.name ?? (isDe ? 'Ohne Kat.' : 'Uncat.')} (${formatMoney(s.amount, txCurrency, fmtOpts)})`)
            .join(', ')
        : t.categoryId
        ? catMap.get(t.categoryId)?.name ?? (isDe ? 'Ohne Kategorie' : 'Uncategorized')
        : t.type === 'TRANSFER'
        ? isDe ? 'Umbuchung' : 'Transfer'
        : isDe ? 'Ohne Kategorie' : 'Uncategorized';

      const dateStr = new Date(t.dateTime).toLocaleDateString(isDe ? 'de-DE' : 'en-US');
      const sign = t.type === 'INCOME' ? '+' : t.type === 'EXPENSE' ? '-' : '';
      const amountFormatted = `${sign}${formatMoney(t.amount, txCurrency, fmtOpts)}`;
      const convertedNote =
        txCurrency !== baseCurrency
          ? `<br/><small style="color:#666">≈ ${escapeHtml(formatMoney(convertAmount(t.amount, txCurrency, baseCurrency, exchangeRates), baseCurrency, fmtOpts))}</small>`
          : '';
      const tagsHtml =
        t.tags && t.tags.length > 0
          ? `<div style="margin-top:2px; font-size:11px; color:#5c3df5; font-family:monospace">${t.tags.map((tg) => `#${escapeHtml(tg)}`).join(' ')}</div>`
          : '';
      const attBadge =
        t.attachments && t.attachments.length > 0
          ? ` <small style="color:#5c3df5">[${t.attachments.length} ${isDe ? 'Beleg(e)' : 'file(s)'}]</small>`
          : '';

      return `
        <tr>
          <td style="white-space:nowrap">${escapeHtml(dateStr)}</td>
          <td>
            <strong>${escapeHtml(t.title || (isDe ? 'Buchung' : 'Transaction'))}</strong>${attBadge}
            ${t.description ? `<br/><small style="color:#666">${escapeHtml(t.description)}</small>` : ''}
            ${tagsHtml}
          </td>
          <td>${escapeHtml(acc?.name ?? (isDe ? 'Konto' : 'Account'))}</td>
          <td>${escapeHtml(catLabel)}</td>
          <td style="text-align:right; font-family:monospace; font-weight:bold; white-space:nowrap; color:${t.type === 'INCOME' ? '#12b880' : '#111'}">${escapeHtml(amountFormatted)}${convertedNote}</td>
        </tr>
      `;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="${isDe ? 'de' : 'en'}">
<head>
  <meta charset="UTF-8"/>
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';"/>
  <title>Ivy Libre — ${escapeHtml(periodName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111; margin: 32px; font-size: 13px; }
    h1 { font-size: 22px; margin: 0 0 4px 0; }
    h2 { font-size: 15px; margin: 24px 0 8px 0; }
    .subtitle { color: #666; font-size: 12px; margin-bottom: 20px; }
    .kpi-row { display: flex; gap: 14px; margin-bottom: 20px; }
    .kpi-card { flex: 1; border: 1px solid #ddd; padding: 14px; border-radius: 8px; background: #fafafa; }
    .kpi-card h3 { margin: 0 0 6px 0; font-size: 11px; color: #666; text-transform: uppercase; letter-spacing: 0.04em; }
    .kpi-card p { margin: 0; font-size: 18px; font-weight: bold; font-family: monospace; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }
    th, td { border-bottom: 1px solid #eee; padding: 8px 6px; text-align: left; vertical-align: top; }
    th { background: #f5f5f7; font-weight: 600; }
    .footer { margin-top: 32px; font-size: 11px; color: #888; text-align: center; border-top: 1px solid #eee; padding-top: 16px; }
    @media print { body { margin: 16px; } tr { page-break-inside: avoid; } }
  </style>
</head>
<body>
  <h1>Ivy Libre — ${isDe ? 'Finanzbericht' : 'Financial Report'}</h1>
  <div class="subtitle">${isDe ? 'Zeitraum' : 'Period'}: ${escapeHtml(periodName)} · ${transactions.length} ${isDe ? 'Buchungen' : 'entries'} · ${isDe ? 'Erstellt am' : 'Generated'} ${escapeHtml(new Date().toLocaleDateString(isDe ? 'de-DE' : 'en-US'))} · 100% lokal &amp; FOSS</div>

  <div class="kpi-row">
    <div class="kpi-card">
      <h3>${isDe ? 'Einnahmen' : 'Income'}</h3>
      <p style="color:#12b880">+${escapeHtml(formatMoney(totalIncome, baseCurrency, fmtOpts))}</p>
    </div>
    <div class="kpi-card">
      <h3>${isDe ? 'Ausgaben' : 'Expenses'}</h3>
      <p style="color:#111">-${escapeHtml(formatMoney(totalExpense, baseCurrency, fmtOpts))}</p>
    </div>
    <div class="kpi-card">
      <h3>${isDe ? 'Netto' : 'Net'}</h3>
      <p style="color:${net >= 0 ? '#12b880' : '#f53d3d'}">${escapeHtml(formatMoney(net, baseCurrency, { ...fmtOpts, showSign: true }))}</p>
    </div>
  </div>

  ${
    catSummaryRows
      ? `<h2>${isDe ? 'Ausgaben nach Kategorie' : 'Expenses by Category'}</h2>
      <table>
        <thead>
          <tr>
            <th>${isDe ? 'Kategorie' : 'Category'}</th>
            <th style="text-align:right">${isDe ? 'Summe' : 'Total'} (${escapeHtml(baseCurrency)})</th>
            <th style="text-align:right">${isDe ? 'Anteil' : 'Share'}</th>
          </tr>
        </thead>
        <tbody>${catSummaryRows}</tbody>
      </table>`
      : ''
  }

  <h2>${isDe ? 'Vollständige Buchungsübersicht' : 'Complete Transaction Ledger'}</h2>
  <table>
    <thead>
      <tr>
        <th>${isDe ? 'Datum' : 'Date'}</th>
        <th>${isDe ? 'Titel / Notiz' : 'Title / Note'}</th>
        <th>${isDe ? 'Konto' : 'Account'}</th>
        <th>${isDe ? 'Kategorie' : 'Category'}</th>
        <th style="text-align:right">${isDe ? 'Betrag' : 'Amount'}</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || `<tr><td colspan="5" style="text-align:center; color:#666">${isDe ? 'Keine Buchungen in diesem Zeitraum.' : 'No transactions in this period.'}</td></tr>`}
    </tbody>
  </table>

  <div class="footer">
    Ivy Libre · Open Source &amp; Privacy-First · ${isDe ? 'Alle Berechnungen in Basiswährung' : 'Totals converted to'} ${escapeHtml(baseCurrency)}.
  </div>
</body>
</html>`;
}

/**
 * Safely print the financial report using a hidden same-origin iframe (never blocked by popup blockers
 * and immune to XSS via strict HTML escaping).
 */
export function generatePrintableFinancialReport(
  transactions: Transaction[],
  accounts: Account[],
  categories: Category[],
  baseCurrency: string,
  periodName: string,
  options: PrintableReportOptions = {}
): void {
  const html = buildFinancialReportHtml(transactions, accounts, categories, baseCurrency, periodName, options);

  try {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    const cleanup = () => {
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1000);
    };

    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        downloadFile(html, `ivy-libre-report-${new Date().toISOString().slice(0, 10)}.html`, 'text/html;charset=utf-8');
      } finally {
        cleanup();
      }
    };
    iframe.srcdoc = html;
  } catch {
    downloadFile(html, `ivy-libre-report-${new Date().toISOString().slice(0, 10)}.html`, 'text/html;charset=utf-8');
  }
}

/**
 * Export a complete DACH Tax Package (.zip) containing:
 *  - Printable HTML/PDF report
 *  - Full CSV ledger (incl. tags & splits)
 *  - All attached receipt photos & PDFs inside /belege/
 */
export async function exportDachTaxPackageZip(params: {
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  baseCurrency: string;
  periodName: string;
  exchangeRates: ExchangeRate[];
  lang?: 'de' | 'en';
  onlyTaxTags?: boolean;
}): Promise<{ exportedCount: number; receiptCount: number }> {
  const { transactions, accounts, categories, baseCurrency, periodName, exchangeRates, lang = 'de', onlyTaxTags = false } = params;
  const taxTagKeywords = ['steuer', 'tax', 'werbungskosten', 'handwerker', 'spende', 'fortbildung', 'homeoffice', 'absetzbar'];

  const selected = onlyTaxTags
    ? transactions.filter((t) => (t.tags ?? []).some((tg) => taxTagKeywords.some((kw) => tg.toLowerCase().includes(kw))))
    : transactions;

  const zip = new JSZip();
  const safePeriod = sanitizeFilename(periodName);

  const reportHtml = buildFinancialReportHtml(selected, accounts, categories, baseCurrency, periodName, {
    exchangeRates,
    hideBalance: false,
    showDecimals: true,
    lang,
  });
  zip.file(`Finanzbericht_${safePeriod}.html`, reportHtml);

  const csv = exportTransactionsToCsv(selected, accounts, categories);
  zip.file(`Buchungen_${safePeriod}.csv`, '\uFEFF' + csv);

  let receiptCount = 0;
  const receiptsFolder = zip.folder('belege');
  if (receiptsFolder) {
    for (const t of selected) {
      if (!t.attachments || t.attachments.length === 0) continue;
      const datePrefix = t.dateTime.slice(0, 10);
      const titleSlug = sanitizeFilename(t.title || 'beleg');
      for (let i = 0; i < t.attachments.length; i++) {
        const att = t.attachments[i];
        if (!isSafeAttachmentDataUrl(att.dataUrl)) continue;
        const bytes = dataUrlToUint8Array(att.dataUrl);
        if (!bytes) continue;
        const ext = att.mimeType === 'application/pdf' ? 'pdf' : att.mimeType.includes('png') ? 'png' : 'jpg';
        const baseName = sanitizeFilename(att.name.replace(/\.[^.]+$/, ''));
        const filename = `${datePrefix}_${titleSlug}_${i + 1}_${baseName}.${ext}`;
        receiptsFolder.file(filename, bytes);
        receiptCount++;
      }
    }
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  downloadFile(zipBlob, `ivy-libre-steuerpaket-${safePeriod}-${new Date().toISOString().slice(0, 10)}.zip`, 'application/zip');

  return { exportedCount: selected.length, receiptCount };
}
