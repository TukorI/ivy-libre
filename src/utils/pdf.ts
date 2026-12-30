import type { Transaction, Account, Category } from '../types';
import { formatMoney } from './format';

export function generatePrintableFinancialReport(
  transactions: Transaction[],
  accounts: Account[],
  categories: Category[],
  baseCurrency: string,
  periodName: string
): void {
  const accMap = new Map(accounts.map((a) => [a.id, a]));
  const catMap = new Map(categories.map((c) => [c.id, c]));

  let totalIncome = 0;
  let totalExpense = 0;

  for (const t of transactions) {
    if (t.type === 'INCOME') totalIncome += t.amount;
    if (t.type === 'EXPENSE') totalExpense += t.amount;
  }
  const net = totalIncome - totalExpense;

  const rowsHtml = transactions
    .slice(0, 100)
    .map((t) => {
      const acc = accMap.get(t.accountId);
      const cat = t.categoryId ? catMap.get(t.categoryId) : undefined;
      const dateStr = new Date(t.dateTime).toLocaleDateString();
      const sign = t.type === 'INCOME' ? '+' : t.type === 'EXPENSE' ? '-' : '';
      const amountFormatted = `${sign} ${formatMoney(t.amount, acc?.currency ?? baseCurrency)}`;
      return `
        <tr>
          <td>${dateStr}</td>
          <td><strong>${t.title || 'Transaction'}</strong><br/><small style="color:#666">${t.description || ''}</small></td>
          <td>${acc?.name ?? 'Account'}</td>
          <td>${cat?.name ?? 'Uncategorized'}</td>
          <td style="text-align:right; font-family:monospace; font-weight:bold; color:${t.type === 'INCOME' ? '#12b880' : '#111'}">${amountFormatted}</td>
        </tr>
      `;
    })
    .join('');

  const html = `
    <!DOCTYPE html>
    <html lang="de">
    <head>
      <meta charset="UTF-8"/>
      <title>Ivy Libre Financial Report — ${periodName}</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111; margin: 40px; }
        h1 { font-size: 22px; margin-bottom: 4px; }
        .subtitle { color: #666; font-size: 13px; margin-bottom: 24px; }
        .kpi-row { display: flex; gap: 16px; margin-bottom: 24px; }
        .kpi-card { flex: 1; border: 1px solid #ddd; padding: 16px; border-radius: 8px; background: #fafafa; }
        .kpi-card h3 { margin: 0 0 8px 0; font-size: 12px; color: #666; text-transform: uppercase; }
        .kpi-card p { margin: 0; font-size: 18px; font-weight: bold; font-family: monospace; }
        table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 13px; }
        th, td { border-bottom: 1px solid #eee; padding: 10px 8px; text-align: left; }
        th { background: #f5f5f7; font-weight: 600; }
        .footer { margin-top: 40px; font-size: 11px; color: #888; text-align: center; border-top: 1px solid #eee; pt: 16px; }
      </style>
    </head>
    <body>
      <h1>Ivy Libre — Financial Report</h1>
      <div class="subtitle">Periode: ${periodName} · Erstellt am ${new Date().toLocaleDateString()} · 100% lokal & FOSS</div>

      <div class="kpi-row">
        <div class="kpi-card">
          <h3>Einnahmen</h3>
          <p style="color:#12b880">+${formatMoney(totalIncome, baseCurrency)}</p>
        </div>
        <div class="kpi-card">
          <h3>Ausgaben</h3>
          <p style="color:#111">-${formatMoney(totalExpense, baseCurrency)}</p>
        </div>
        <div class="kpi-card">
          <h3>Netto</h3>
          <p style="color:${net >= 0 ? '#12b880' : '#f53d3d'}">${formatMoney(net, baseCurrency, { showSign: true })}</p>
        </div>
      </div>

      <h2>Buchungsübersicht</h2>
      <table>
        <thead>
          <tr>
            <th>Datum</th>
            <th>Titel / Beschreibung</th>
            <th>Konto</th>
            <th>Kategorie</th>
            <th style="text-align:right">Betrag</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || '<tr><td colspan="5" style="text-align:center; color:#666">Keine Buchungen in dieser Periode.</td></tr>'}
        </tbody>
      </table>

      <div class="footer">
        Ivy Libre Haushaltsbuch · Open Source & Privacy-First · Keine Datenübertragung an Server.
      </div>
      <script>
        window.onload = function() { window.print(); };
      </script>
    </body>
    </html>
  `;

  const win = window.open('', '_blank');
  if (win) {
    win.document.write(html);
    win.document.close();
  }
}
